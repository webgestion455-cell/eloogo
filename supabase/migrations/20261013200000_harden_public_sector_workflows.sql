-- ElooGo sector workflow hardening
-- Commerce checkout: use the authoritative product price and reserve configured stock in the same transaction.
-- Public order creation: refuse orders for inactive tenants and serialize order numbers per tenant.
-- Give commerce managers access to manage public orders and sellers read-only access.
insert into public.role_permissions (sector, role, permission)
values
  ('commerce', 'manager', 'orders.view'),
  ('commerce', 'manager', 'orders.manage'),
  ('commerce', 'seller', 'orders.view')
on conflict (sector, role, permission) do nothing;

CREATE OR REPLACE FUNCTION public.place_order(p_slug text, p_type text, p_name text, p_phone text, p_email text DEFAULT ''::text, p_address text DEFAULT ''::text, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision, p_zone uuid DEFAULT NULL::uuid, p_table text DEFAULT ''::text, p_notes text DEFAULT ''::text, p_items jsonb DEFAULT '[]'::jsonb, p_promo text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  t record;
  it jsonb;
  mi record;
  prod record;
  qty int;
  v_stock int;
  sub numeric := 0;
  lines jsonb := '[]'::jsonb;
  fee numeric := 0;
  disc numeric := 0;
  z record;
  pr record;
  cid uuid;
  num int;
  oid uuid;
  tok text;
  tot numeric;
  v_loyalty_rate numeric := 0.01;
begin
  -- 1. Résolution de l'entreprise (tenant)
  select * into t from public.tenants where slug = lower(p_slug);
  if t is null or t.status <> 'active' then
    raise exception 'not_found';
  end if;

  -- 2. Validation du type de commande
  if p_type not in ('dine_in', 'takeaway', 'delivery') then
    raise exception 'invalid_type';
  end if;

  -- 3. Validation des contacts
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_phone), '') = '' then
    raise exception 'missing_contact';
  end if;

  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 or jsonb_array_length(p_items) > 50 then
    raise exception 'invalid_items';
  end if;

  -- 4. Taux de fidélité extrait de settings JSONB (sécurisé, ne dépend pas d'une colonne de table)
  if t.settings is not null and (t.settings->>'loyalty_rate') is not null then
    begin
      v_loyalty_rate := (t.settings->>'loyalty_rate')::numeric;
    exception when others then
      v_loyalty_rate := 0.01;
    end;
  end if;

  -- 5. Validate restaurant menu items or commerce products, and reserve stock atomically.
  for it in select * from jsonb_array_elements(p_items) loop
    qty := greatest(1, least(50, coalesce((it->>'qty')::int, 1)));

    select id, name, price into mi
      from public.menu_items
     where id = (it->>'item_id')::uuid
       and tenant_id = t.id
       and available = true;

    if mi.id is null then
      select id, title as name,
             coalesce(amount, nullif(data->>'price', '')::numeric, 0) as price,
             status, data
        into prod
        from public.records
       where id = (it->>'item_id')::uuid
         and tenant_id = t.id
         and kind = 'product'
       for update;

      if prod.id is null
         or lower(coalesce(prod.status, '')) in ('rupture', 'archivé', 'archive', 'archived', 'indisponible') then
        raise exception 'item_unavailable';
      end if;

      -- A configured quantity is treated as inventory. Without quantity, only an explicitly
      -- available legacy item may be ordered.
      if nullif(trim(coalesce(prod.data->>'quantity', '')), '') is not null then
        begin
          v_stock := (prod.data->>'quantity')::integer;
        exception when others then
          raise exception 'invalid_stock';
        end;
        if v_stock < 0 or v_stock < qty then
          raise exception 'insufficient_stock';
        end if;

        update public.records
           set data = jsonb_set(data, '{quantity}', to_jsonb((v_stock - qty)::text), true),
               status = case when v_stock - qty = 0 then 'rupture' else status end,
               updated_at = now()
         where id = prod.id
           and tenant_id = t.id;
      elsif lower(coalesce(prod.status, '')) not in ('en stock', 'disponible') then
        raise exception 'item_unavailable';
      end if;

      sub := sub + (prod.price * qty);
      lines := lines || jsonb_build_object(
        'item_id', prod.id,
        'name', prod.name,
        'price', prod.price,
        'qty', qty
      );
    else
      sub := sub + (mi.price * qty);
      lines := lines || jsonb_build_object(
        'item_id', mi.id,
        'name', mi.name,
        'price', mi.price,
        'qty', qty
      );
    end if;
  end loop;

  -- 6. Frais de livraison si applicable
  if p_type = 'delivery' and p_zone is not null then
    select * into z from public.delivery_zones
    where id = p_zone and tenant_id = t.id and active = true;
    if z is not null then
      if sub < coalesce(z.min_order, 0) then
        raise exception 'below_minimum';
      end if;
      fee := coalesce(z.fee, 0);
    end if;
  end if;

  -- 7. Code promo éventuel
  if coalesce(p_promo, '') <> '' then
    select * into pr from public.promo_codes
    where tenant_id = t.id and upper(code) = upper(p_promo) and active = true
      and (max_uses is null or uses < max_uses);
    if pr is not null then
      disc := round(sub * pr.percent / 100.0);
      update public.promo_codes set uses = uses + 1 where id = pr.id;
    end if;
  end if;

  tot := greatest(0, sub + fee - disc);

  -- 8. Création ou mise à jour du client (table customers officielle : points, orders_count, total_spent)
  insert into public.customers (tenant_id, name, phone, email, orders_count, total_spent, points)
  values (
    t.id,
    p_name,
    p_phone,
    nullif(trim(p_email), ''),
    1,
    tot,
    floor(tot * v_loyalty_rate)
  )
  on conflict (tenant_id, phone) do update set
    name = excluded.name,
    email = coalesce(nullif(excluded.email, ''), customers.email),
    orders_count = customers.orders_count + 1,
    total_spent = customers.total_spent + excluded.total_spent,
    points = customers.points + excluded.points
  returning id into cid;

  -- 9. Serialize per-tenant numbering to avoid duplicate order numbers under concurrency.
  perform pg_advisory_xact_lock(hashtextextended(t.id::text, 0));
  select coalesce(max(number), 1000) + 1 into num from public.orders where tenant_id = t.id;

  insert into public.orders (
    tenant_id,
    number,
    type,
    customer_id,
    customer_name,
    customer_phone,
    table_label,
    items,
    subtotal,
    delivery_fee,
    discount,
    total,
    notes,
    delivery_address,
    dest_lat,
    dest_lng,
    zone_id
  )
  values (
    t.id,
    num,
    p_type,
    cid,
    p_name,
    p_phone,
    nullif(trim(p_table), ''),
    lines,
    sub,
    fee,
    disc,
    tot,
    nullif(trim(p_notes), ''),
    nullif(trim(p_address), ''),
    p_lat,
    p_lng,
    case when p_type = 'delivery' then p_zone else null end
  )
  returning id, tracking_token into oid, tok;

  return jsonb_build_object(
    'order_id', oid,
    'number', num,
    'tracking_token', tok,
    'total', tot
  );
end;
$function$
;


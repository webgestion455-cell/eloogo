-- Keep order creation, stock/customer accounting and notifications consistent with checkout outcome.
alter table public.orders add column if not exists promo_code text;

drop function if exists public.place_order(text, text, text, text, text, text, double precision, double precision, uuid, text, text, jsonb, text);

CREATE OR REPLACE FUNCTION public.place_order(p_slug text, p_type text, p_name text, p_phone text, p_email text DEFAULT ''::text, p_address text DEFAULT ''::text, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision, p_zone uuid DEFAULT NULL::uuid, p_table text DEFAULT ''::text, p_notes text DEFAULT ''::text, p_items jsonb DEFAULT '[]'::jsonb, p_promo text DEFAULT ''::text, p_payment_method text DEFAULT 'cash'::text, p_source text DEFAULT 'online'::text)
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
  v_promo_code text := null;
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
      v_promo_code := pr.code;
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
    zone_id,
    promo_code,
    payment_method,
    source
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
    case when p_type = 'delivery' then p_zone else null end,
    v_promo_code,
    p_payment_method,
    p_source
  )
  returning id, tracking_token into oid, tok;

  return jsonb_build_object(
    'order_id', oid,
    'number', num,
    'tracking_token', tok,
    'total', tot
  );
end;
$function$;

revoke all on function public.place_order(text,text,text,text,text,text,double precision,double precision,uuid,text,text,jsonb,text,text,text) from public, anon, authenticated;
grant execute on function public.place_order(text,text,text,text,text,text,double precision,double precision,uuid,text,text,jsonb,text,text,text) to service_role;

CREATE OR REPLACE FUNCTION public.notify_order_activity()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_slug text;
  v_actor uuid := auth.uid();
  v_event text;
  v_title text;
  v_body text;
  v_customer_email text;
  v_customer_name text;
  v_customer_notify boolean := false;
  v_paid_changed boolean := false;
  v_payment_failed boolean := false;
  v_assignment_changed boolean := false;
  v_status_changed boolean := false;
  v_driver_user_id uuid;
begin
  select slug into v_slug from public.tenants where id = NEW.tenant_id;
  if v_slug is null then return NEW; end if;

  if TG_OP = 'INSERT' then
    -- Online card/Mobile Money orders are not real orders until the provider confirms payment.
    -- Do not notify staff or the customer while checkout is pending.
    if NEW.source = 'online'
       and NEW.payment_method in ('mobile_money', 'card')
       and coalesce(NEW.payment_status, 'unpaid') <> 'paid' then
      return NEW;
    end if;
    v_event := 'order.created';
    v_title := 'Nouvelle commande reçue';
    v_body := 'Commande #' || NEW.number || ' · ' || coalesce(NEW.customer_name, 'Client')
      || ' · ' || to_char(coalesce(NEW.total, 0), 'FM999G999G990D00');
    v_customer_notify := true;
    v_assignment_changed := NEW.driver_id is not null;
  elsif NEW.driver_id is distinct from OLD.driver_id then
    v_assignment_changed := true;
    v_event := case when NEW.driver_id is null then 'delivery.unassigned' else 'delivery.assigned' end;
    v_title := case when NEW.driver_id is null then 'Livraison réattribuée' else 'Livraison assignée' end;
    v_body := 'Commande #' || NEW.number || ' · ' || coalesce(NEW.customer_name, 'Client');
  elsif NEW.status is distinct from OLD.status then
    v_status_changed := true;
    v_event := 'order.status.' || coalesce(NEW.status, 'updated');
    v_title := 'Commande #' || NEW.number || ' : ' || replace(coalesce(NEW.status, 'updated'), '_', ' ');
    v_body := coalesce(NEW.customer_name, 'Client') || ' · le statut de la commande a changé';
    v_customer_notify := true;
  elsif NEW.payment_status is distinct from OLD.payment_status then
    -- A successful online payment is the point at which a web order becomes visible to staff.
    if NEW.source = 'online' and NEW.payment_method in ('mobile_money', 'card') then
      if NEW.payment_status = 'paid' then
        v_event := 'order.created';
        v_title := 'Nouvelle commande reçue';
        v_body := 'Commande #' || NEW.number || ' · ' || coalesce(NEW.customer_name, 'Client')
          || ' · ' || to_char(coalesce(NEW.total, 0), 'FM999G999G990D00');
        v_paid_changed := true;
        v_customer_notify := true;
      elsif NEW.payment_status in ('failed', 'cancelled') then
        v_event := 'order.payment.' || NEW.payment_status;
        v_title := 'Paiement de la commande #' || NEW.number;
        v_body := 'Le paiement n’a pas abouti. La commande reste disponible pour une nouvelle tentative.';
        v_payment_failed := true;
        v_customer_notify := true;
      else
        return NEW;
      end if;
    else
      v_event := 'order.payment.' || coalesce(NEW.payment_status, 'updated');
      v_title := 'Paiement de la commande #' || NEW.number;
      v_body := 'Statut du paiement : ' || coalesce(NEW.payment_status, 'mis à jour');
      v_paid_changed := (NEW.payment_status = 'paid');
      v_payment_failed := NEW.payment_status in ('failed', 'cancelled');
      v_customer_notify := v_paid_changed or v_payment_failed;
    end if;
  else
    return NEW;
  end if;

  -- Failed online attempts are customer-facing only; they must never look like new orders to staff.
  if not (
    NEW.source = 'online'
    and NEW.payment_method in ('mobile_money', 'card')
    and NEW.payment_status in ('failed', 'cancelled')
  ) then
    perform public.enqueue_tenant_notification(
      NEW.tenant_id, v_actor, v_event, v_title, v_body, '/app/' || v_slug || '/orders'
    );
  end if;

  -- Explicit delivery assignment/status notifications go only to the assigned driver account.
  if NEW.driver_id is not null and (v_assignment_changed or v_status_changed) then
    select d.user_id into v_driver_user_id
      from public.drivers d
     where d.id = NEW.driver_id and d.tenant_id = NEW.tenant_id and d.active = true;

    if v_driver_user_id is not null and v_driver_user_id is distinct from v_actor
       and exists (
         select 1 from public.tenant_members tm
          where tm.tenant_id = NEW.tenant_id and tm.user_id = v_driver_user_id
       ) then
      insert into public.notifications(tenant_id, user_id, event_key, title, body, action_url, entity_type, entity_id)
      values (
        NEW.tenant_id, v_driver_user_id,
        case when v_assignment_changed then 'delivery.assigned' else 'delivery.order_status' end,
        case when v_assignment_changed then 'Une livraison vous a été assignée' else 'Mise à jour de votre livraison' end,
        'Commande #' || NEW.number || ' · ' || replace(coalesce(NEW.status, 'en cours'), '_', ' '),
        '/app/' || v_slug || '/orders', 'order', NEW.id
      );
    end if;
  end if;

  if v_customer_notify then
    select email, name into v_customer_email, v_customer_name
      from public.customers
     where id = NEW.customer_id and tenant_id = NEW.tenant_id;

    if coalesce(v_customer_email, '') ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$' then
      insert into public.notifications(
        tenant_id, user_id, recipient_email, recipient_name, event_key, title, body, action_url, entity_type, entity_id
      )
      values (
        NEW.tenant_id, null, left(v_customer_email, 320), left(v_customer_name, 120), 'customer.' || v_event,
        case when TG_OP = 'INSERT' then 'Votre commande a bien été reçue'
             when v_paid_changed then 'Paiement confirmé'
             when v_payment_failed and NEW.payment_status = 'failed' then 'Paiement non finalisé'
             when v_payment_failed then 'Commande annulée'
             else 'Mise à jour de votre commande' end,
        case when TG_OP = 'INSERT' then 'Votre commande #' || NEW.number || ' auprès de ' || (select name from public.tenants where id = NEW.tenant_id) || ' a bien été enregistrée.'
             when v_paid_changed then 'Le paiement de votre commande #' || NEW.number || ' a été confirmé.'
             when v_payment_failed and NEW.payment_status = 'failed' then 'Le paiement de votre commande #' || NEW.number || ' n''a pas abouti. Ouvrez le lien de suivi pour réessayer ou contactez l''établissement.'
             when v_payment_failed then 'La commande #' || NEW.number || ' a été annulée. Contactez l''établissement si vous avez déjà effectué un paiement.'
             else 'Le statut de votre commande #' || NEW.number || ' est désormais : ' || replace(coalesce(NEW.status, 'mis à jour'), '_', ' ') || '.' end,
        '/track/' || NEW.tracking_token, 'order', NEW.id
      );
    end if;
  end if;

  return NEW;
end;
$$;

-- Restore restaurant recipe ingredients when an unpaid online checkout is removed before preparation.
create or replace function public.restore_restaurant_stock_on_order_delete()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_consumption public.restaurant_order_consumptions%rowtype;
  v_need record;
begin
  select * into v_consumption
    from public.restaurant_order_consumptions
   where order_id = OLD.id
   for update;

  if found and v_consumption.prepared_at is null and v_consumption.released_at is null then
    for v_need in
      select ingredient_id, quantity, unit_cost
        from public.restaurant_ingredient_movements
       where tenant_id = OLD.tenant_id
         and reference = OLD.id::text
         and direction = 'out'
         and reason = 'Réservation de stock pour commande #' || OLD.number
    loop
      insert into public.restaurant_ingredient_movements(
        tenant_id, ingredient_id, direction, quantity, unit_cost, reason, reference
      ) values (
        OLD.tenant_id, v_need.ingredient_id, 'in', v_need.quantity, v_need.unit_cost,
        'Restitution après échec du paiement de commande #' || OLD.number, OLD.id::text
      );
    end loop;
    update public.restaurant_order_consumptions
       set released_at = now()
     where order_id = OLD.id;
  end if;
  return OLD;
end;
$$;
revoke all on function public.restore_restaurant_stock_on_order_delete() from public, anon, authenticated;
drop trigger if exists restore_restaurant_stock_on_order_delete on public.orders;
create trigger restore_restaurant_stock_on_order_delete
before delete on public.orders
for each row
when (OLD.source = 'online' and coalesce(OLD.payment_status, 'unpaid') <> 'paid' and OLD.status <> 'cancelled')
execute function public.restore_restaurant_stock_on_order_delete();

-- Reverse customer counters/points and promo usage for a checkout removed before payment.
create or replace function public.rollback_unpaid_online_order_side_effects()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_rate numeric := 0.01;
  v_settings jsonb;
begin
  if OLD.source <> 'online' or coalesce(OLD.payment_status, 'unpaid') = 'paid' or OLD.status = 'cancelled' then
    return OLD;
  end if;

  select settings into v_settings from public.tenants where id = OLD.tenant_id;
  if v_settings ? 'loyalty_rate' then
    begin
      v_rate := (v_settings->>'loyalty_rate')::numeric;
    exception when others then
      v_rate := 0.01;
    end;
  end if;
  v_rate := greatest(0, least(1, coalesce(v_rate, 0.01)));

  if OLD.customer_id is not null then
    update public.customers
       set orders_count = greatest(0, coalesce(orders_count, 0) - 1),
           total_spent = greatest(0, coalesce(total_spent, 0) - coalesce(OLD.total, 0)),
           points = greatest(0, coalesce(points, 0) - floor(coalesce(OLD.total, 0) * v_rate))
     where id = OLD.customer_id and tenant_id = OLD.tenant_id;
  end if;

  if nullif(trim(coalesce(OLD.promo_code, '')), '') is not null then
    update public.promo_codes
       set uses = greatest(0, coalesce(uses, 0) - 1)
     where tenant_id = OLD.tenant_id and upper(code) = upper(OLD.promo_code);
  end if;
  return OLD;
end;
$$;
revoke all on function public.rollback_unpaid_online_order_side_effects() from public, anon, authenticated;
drop trigger if exists rollback_unpaid_online_order_side_effects on public.orders;
create trigger rollback_unpaid_online_order_side_effects
after delete on public.orders
for each row
when (OLD.source = 'online' and coalesce(OLD.payment_status, 'unpaid') <> 'paid' and OLD.status <> 'cancelled')
execute function public.rollback_unpaid_online_order_side_effects();

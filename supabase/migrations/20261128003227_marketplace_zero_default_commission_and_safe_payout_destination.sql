CREATE OR REPLACE FUNCTION public.marketplace_checkout(p_items jsonb, p_name text, p_phone text, p_email text, p_address jsonb, p_payment_method text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  u uuid := auth.uid();
  oid uuid;
  cur text;
  grp record;
  ln jsonb;
  prod record;
  qty integer;
  sub numeric;
  fee numeric;
  com numeric;
  soid uuid;
  arr jsonb;
  cnt integer := 0;
  grand numeric := 0;
  ship numeric := 0;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'authentication_required'; END IF;
  IF length(trim(COALESCE(p_name,''))) < 2 OR length(trim(COALESCE(p_phone,''))) < 6 THEN RAISE EXCEPTION 'buyer_contact_required'; END IF;
  IF jsonb_typeof(COALESCE(p_items,'[]'::jsonb)) <> 'array' OR jsonb_array_length(p_items) = 0 OR jsonb_array_length(p_items) > 40 THEN RAISE EXCEPTION 'invalid_cart'; END IF;
  IF p_payment_method <> 'cash_on_delivery' THEN RAISE EXCEPTION 'payment_method_not_configured'; END IF;
  IF jsonb_typeof(COALESCE(p_address,'{}'::jsonb)) <> 'object' THEN RAISE EXCEPTION 'invalid_address'; END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_items) i
    WHERE NOT EXISTS (
      SELECT 1 FROM public.records r
      JOIN public.tenants t ON t.id = r.tenant_id AND t.status = 'active'
      JOIN public.marketplace_sellers s ON s.tenant_id = t.id AND s.status = 'active'
      WHERE r.id = (i->>'product_id')::uuid AND r.kind = 'product' AND r.is_public = true
        AND EXISTS (SELECT 1 FROM public.sites st WHERE st.tenant_id = t.id AND st.published IS NOT NULL)
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.marketplace_external_products ep
      JOIN public.marketplace_sellers s ON s.id = ep.seller_id AND s.status = 'active'
      WHERE ep.id = (i->>'product_id')::uuid AND ep.status = 'published'
    )
  ) THEN RAISE EXCEPTION 'item_unavailable'; END IF;

  SELECT COALESCE(
    NULLIF(upper(trim(r.data->>'currency')), ''),
    NULLIF(upper(trim(t.currency)), ''),
    upper(ep.currency),
    'XOF'
  )
  INTO cur
  FROM jsonb_array_elements(p_items) i
  LEFT JOIN public.records r ON r.id = (i->>'product_id')::uuid AND r.kind = 'product'
  LEFT JOIN public.tenants t ON t.id = r.tenant_id
  LEFT JOIN public.marketplace_external_products ep ON ep.id = (i->>'product_id')::uuid
  LIMIT 1;
  IF cur IS NULL THEN RAISE EXCEPTION 'invalid_cart'; END IF;

  INSERT INTO public.marketplace_orders(
    buyer_user_id,currency,payment_method,payment_status,status,buyer_name,buyer_phone,buyer_email,shipping_address,buyer_note
  )
  VALUES (
    u,cur,'cash_on_delivery','pending','pending',trim(p_name),trim(p_phone),
    NULLIF(trim(COALESCE(p_email,'')),''),COALESCE(p_address,'{}'::jsonb),NULLIF(trim(COALESCE(p_note,'')),'')
  )
  RETURNING id INTO oid;

  FOR grp IN
    SELECT
      r.tenant_id,
      COALESCE(ep.seller_id, es.id) AS seller_id,
      COALESCE(NULLIF(upper(trim(r.data->>'currency')),''), NULLIF(upper(trim(t.currency)),''), upper(ep.currency), 'XOF') AS currency,
      COALESCE(es.commission_rate, 0) AS commission_rate,
      COALESCE(es.shipping_fee, 0) AS shipping_fee
    FROM jsonb_array_elements(p_items) i
    LEFT JOIN public.records r ON r.id = (i->>'product_id')::uuid AND r.kind = 'product'
    LEFT JOIN public.tenants t ON t.id = r.tenant_id AND t.status = 'active'
    LEFT JOIN public.marketplace_external_products ep ON ep.id = (i->>'product_id')::uuid AND ep.status = 'published'
    LEFT JOIN public.marketplace_sellers es ON es.id = ep.seller_id OR es.tenant_id = r.tenant_id
    GROUP BY r.tenant_id, ep.seller_id, es.id, r.data->>'currency', t.currency, ep.currency, es.commission_rate, es.shipping_fee
  LOOP
    IF grp.seller_id IS NULL OR grp.currency <> cur THEN RAISE EXCEPTION 'seller_or_currency_invalid'; END IF;
    sub := 0;
    fee := grp.shipping_fee;
    arr := '[]'::jsonb;

    FOR ln IN SELECT * FROM jsonb_array_elements(p_items) LOOP
      qty := greatest(1, least(99, COALESCE((ln->>'quantity')::integer, 1)));
      SELECT
        r.id,
        r.tenant_id,
        r.title,
        COALESCE(r.amount, NULLIF(r.data->>'price','')::numeric, NULL::numeric) AS price,
        CASE WHEN COALESCE(r.data->>'quantity','') ~ '^[0-9]+$' THEN (r.data->>'quantity')::integer ELSE NULL END AS stock,
        COALESCE(r.data->>'image_url', r.data->>'image', '') AS image,
        r.status,
        t.status AS tenant_status
      INTO prod
      FROM public.records r
      JOIN public.tenants t ON t.id = r.tenant_id
      JOIN public.marketplace_sellers es ON es.tenant_id = r.tenant_id AND es.status = 'active'
      WHERE r.id = (ln->>'product_id')::uuid AND r.kind = 'product' AND r.is_public = true
        AND r.tenant_id = grp.tenant_id
        AND EXISTS (SELECT 1 FROM public.sites st WHERE st.tenant_id = t.id AND st.published IS NOT NULL)
        AND es.id = grp.seller_id
      FOR UPDATE OF r;

      IF NOT FOUND THEN
        SELECT ep.id AS id, NULL::uuid AS tenant_id, ep.title AS title, ep.price AS price, ep.quantity AS stock, COALESCE(ep.image_urls->>0,'') AS image, 'en stock'::text AS status, 'active'::text AS tenant_status
        INTO prod
        FROM public.marketplace_external_products ep
        WHERE ep.id = (ln->>'product_id')::uuid AND ep.seller_id = grp.seller_id AND ep.status = 'published'
        FOR UPDATE;
      END IF;
      IF NOT FOUND THEN CONTINUE; END IF;

      IF prod.tenant_status <> 'active' OR lower(COALESCE(prod.status,'')) IN ('rupture','archivé','archive','archived','indisponible') THEN RAISE EXCEPTION 'item_unavailable'; END IF;
      IF prod.stock IS NOT NULL AND prod.stock < qty THEN RAISE EXCEPTION 'insufficient_stock'; END IF;
      IF prod.stock IS NULL AND prod.tenant_id IS NOT NULL AND lower(COALESCE(prod.status,'')) NOT IN ('en stock','disponible') THEN RAISE EXCEPTION 'item_unavailable'; END IF;
      IF prod.price IS NULL THEN RAISE EXCEPTION 'price_unavailable'; END IF;
      IF prod.price < 0 THEN RAISE EXCEPTION 'invalid_price'; END IF;

      IF prod.tenant_id IS NOT NULL THEN
        IF prod.stock IS NOT NULL THEN
          UPDATE public.records
          SET data = jsonb_set(data, '{quantity}', to_jsonb((prod.stock - qty)::text), true),
            status = CASE WHEN prod.stock - qty = 0 THEN 'rupture' ELSE status END,
            updated_at = now()
          WHERE id = prod.id;
        END IF;
      ELSE
        UPDATE public.marketplace_external_products
        SET quantity = quantity - qty, updated_at = now()
        WHERE id = prod.id;
      END IF;

      sub := sub + prod.price * qty;
      arr := arr || jsonb_build_array(jsonb_build_object('id',prod.id,'title',prod.title,'price',prod.price,'qty',qty,'image',prod.image));
    END LOOP;

    IF jsonb_array_length(arr) = 0 THEN CONTINUE; END IF;
    com := round(sub * grp.commission_rate / 100, 2);
    INSERT INTO public.marketplace_seller_orders(
      marketplace_order_id,seller_id,tenant_id,currency,subtotal,shipping_fee,commission_rate,commission_amount,seller_net,buyer_name,buyer_phone,shipping_address
    )
    VALUES (
      oid,grp.seller_id,grp.tenant_id,cur,sub,fee,grp.commission_rate,com,greatest(0,sub-com+fee),
      trim(p_name),trim(p_phone),COALESCE(p_address,'{}'::jsonb)
    )
    RETURNING id INTO soid;

    INSERT INTO public.marketplace_order_items(seller_order_id,tenant_id,seller_id,product_id,product_title,product_image,unit_price,quantity,line_total)
    SELECT soid,grp.tenant_id,grp.seller_id,(x->>'id')::uuid,x->>'title',x->>'image',(x->>'price')::numeric,(x->>'qty')::integer,(x->>'price')::numeric*(x->>'qty')::integer
    FROM jsonb_array_elements(arr) x;
    INSERT INTO public.marketplace_shipments(seller_order_id) VALUES (soid);

    cnt := cnt + 1;
    grand := grand + sub;
    ship := ship + fee;
  END LOOP;

  IF cnt = 0 THEN RAISE EXCEPTION 'no_valid_items'; END IF;
  UPDATE public.marketplace_orders
  SET subtotal = grand, shipping_total = ship, total = grand + ship, updated_at = now()
  WHERE id = oid;
  DELETE FROM public.marketplace_cart_items ci
  USING public.marketplace_carts c
  WHERE ci.cart_id = c.id AND c.user_id = u;

  RETURN jsonb_build_object(
    'order_id',oid,
    'order_number',(SELECT order_number FROM public.marketplace_orders WHERE id = oid),
    'seller_orders',cnt,
    'currency',cur,
    'subtotal',grand,
    'shipping',ship,
    'total',grand+ship
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.marketplace_request_payout(p_amount numeric, p_currency text, p_method text, p_destination jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s public.marketplace_sellers%rowtype;
  bal numeric;
  pid uuid;
  expected_currency text;
  destination_phone text;
begin
  select * into s from public.marketplace_sellers
  where owner_user_id=auth.uid() and status='active' for update;
  if not found then raise exception 'seller_account_not_active'; end if;
  if p_method <> 'mobile_money' then raise exception 'payout_method_not_configured'; end if;
  if jsonb_typeof(coalesce(p_destination,'{}'::jsonb)) <> 'object' then raise exception 'invalid_payout_destination'; end if;
  destination_phone := trim(coalesce(p_destination->>'phone',''));
  if length(destination_phone) < 6 or length(destination_phone) > 30 then raise exception 'payout_destination_required'; end if;
  select coalesce(
    (select nullif(upper(trim(r.data->>'currency')), '') from public.records r
      where r.tenant_id=s.tenant_id and r.kind='product' and r.is_public=true
      order by r.created_at desc limit 1),
    nullif(upper(trim(t.currency)), ''),
    (select upper(ep.currency) from public.marketplace_external_products ep where ep.seller_id=s.id limit 1),
    'XOF'
  ) into expected_currency
  from (select 1) x left join public.tenants t on t.id=s.tenant_id;
  if upper(trim(coalesce(p_currency,''))) <> expected_currency then raise exception 'currency_mismatch'; end if;
  select coalesce(sum(seller_net),0)-coalesce((
    select sum(amount) from public.marketplace_payouts
    where seller_id=s.id and status in ('requested','approved','processing','paid')
  ),0) into bal
  from public.marketplace_seller_orders
  where seller_id=s.id and payment_status='paid' and status='delivered';
  if p_amount is null or p_amount<=0 or p_amount>bal then raise exception 'insufficient_available_balance'; end if;
  insert into public.marketplace_payouts(seller_id,amount,currency,method,destination)
  values(s.id,p_amount,expected_currency,'mobile_money',jsonb_build_object('phone',destination_phone))
  returning id into pid;
  return pid;
end;
$function$;

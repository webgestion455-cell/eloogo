ALTER TABLE public.marketplace_orders
  ADD COLUMN IF NOT EXISTS idempotency_key uuid;

CREATE UNIQUE INDEX IF NOT EXISTS marketplace_orders_buyer_idempotency_key_uidx
  ON public.marketplace_orders (buyer_user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE OR REPLACE FUNCTION public.marketplace_checkout_idempotent(
  p_items jsonb,
  p_name text,
  p_phone text,
  p_email text,
  p_address jsonb,
  p_payment_method text,
  p_note text,
  p_idempotency_key uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_existing public.marketplace_orders%rowtype;
  v_result jsonb;
  v_order_id uuid;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'authentication_required'; END IF;
  IF p_idempotency_key IS NULL THEN RAISE EXCEPTION 'idempotency_key_required'; END IF;

  SELECT * INTO v_existing
  FROM public.marketplace_orders
  WHERE buyer_user_id = v_user AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'order_id', v_existing.id,
      'order_number', v_existing.order_number,
      'seller_orders', (SELECT count(*) FROM public.marketplace_seller_orders WHERE marketplace_order_id = v_existing.id),
      'currency', v_existing.currency,
      'subtotal', v_existing.subtotal,
      'shipping', v_existing.shipping_total,
      'total', v_existing.total
    );
  END IF;

  BEGIN
    v_result := public.marketplace_checkout(p_items, p_name, p_phone, p_email, p_address, p_payment_method, p_note);
    v_order_id := (v_result->>'order_id')::uuid;
    UPDATE public.marketplace_orders
    SET idempotency_key = p_idempotency_key, updated_at = now()
    WHERE id = v_order_id AND buyer_user_id = v_user;
    IF NOT FOUND THEN RAISE EXCEPTION 'checkout_order_not_owned'; END IF;
    RETURN v_result;
  EXCEPTION WHEN unique_violation THEN
    SELECT * INTO v_existing
    FROM public.marketplace_orders
    WHERE buyer_user_id = v_user AND idempotency_key = p_idempotency_key;
    IF NOT FOUND THEN RAISE; END IF;
    RETURN jsonb_build_object(
      'order_id', v_existing.id,
      'order_number', v_existing.order_number,
      'seller_orders', (SELECT count(*) FROM public.marketplace_seller_orders WHERE marketplace_order_id = v_existing.id),
      'currency', v_existing.currency,
      'subtotal', v_existing.subtotal,
      'shipping', v_existing.shipping_total,
      'total', v_existing.total
    );
  END;
END;
$function$;

REVOKE ALL ON FUNCTION public.marketplace_checkout_idempotent(jsonb,text,text,text,jsonb,text,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marketplace_checkout_idempotent(jsonb,text,text,text,jsonb,text,text,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.marketplace_cart_add(p_product uuid, p_quantity integer DEFAULT 1)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  u uuid := auth.uid();
  cid uuid;
  tid uuid;
  sid uuid;
  qty integer;
  stock integer;
  current_qty integer := 0;
  product_status text;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'authentication_required'; END IF;
  qty := greatest(1, least(99, coalesce(p_quantity, 1)));

  SELECT r.tenant_id,
    CASE WHEN COALESCE(r.data->>'quantity','') ~ '^[0-9]+$' THEN (r.data->>'quantity')::integer ELSE NULL END,
    r.status
  INTO tid, stock, product_status
  FROM public.records r
  JOIN public.tenants t ON t.id = r.tenant_id AND t.status = 'active'
  JOIN public.marketplace_sellers s ON s.tenant_id = t.id AND s.status = 'active'
  WHERE r.id = p_product AND r.kind = 'product' AND r.is_public = true
    AND EXISTS (SELECT 1 FROM public.sites st WHERE st.tenant_id = t.id AND st.published IS NOT NULL);

  IF tid IS NULL THEN
    SELECT ep.seller_id, ep.quantity, ep.status
    INTO sid, stock, product_status
    FROM public.marketplace_external_products ep
    JOIN public.marketplace_sellers s ON s.id = ep.seller_id AND s.status = 'active'
    WHERE ep.id = p_product AND ep.status = 'published';
  END IF;

  IF tid IS NULL AND sid IS NULL THEN RAISE EXCEPTION 'product_unavailable'; END IF;

  INSERT INTO public.marketplace_carts(user_id)
  VALUES (u)
  ON CONFLICT(user_id) DO UPDATE SET updated_at = now()
  RETURNING id INTO cid;

  SELECT COALESCE(quantity, 0) INTO current_qty
  FROM public.marketplace_cart_items
  WHERE cart_id = cid AND product_id = p_product;

  IF tid IS NOT NULL THEN
    IF stock IS NOT NULL AND current_qty + qty > stock THEN RAISE EXCEPTION 'insufficient_stock'; END IF;
    IF stock IS NULL AND lower(COALESCE(product_status, '')) NOT IN ('en stock', 'disponible') THEN RAISE EXCEPTION 'product_unavailable'; END IF;
  ELSE
    IF COALESCE(stock, 0) < current_qty + qty THEN RAISE EXCEPTION 'insufficient_stock'; END IF;
  END IF;

  IF current_qty + qty > 99 THEN RAISE EXCEPTION 'invalid_quantity'; END IF;

  INSERT INTO public.marketplace_cart_items(cart_id, tenant_id, product_id, seller_id, quantity)
  VALUES (cid, tid, p_product, sid, qty)
  ON CONFLICT(cart_id, product_id) DO UPDATE
    SET quantity = public.marketplace_cart_items.quantity + EXCLUDED.quantity,
        updated_at = now();

  RETURN cid;
END;
$function$;

CREATE OR REPLACE FUNCTION public.marketplace_cart_update(p_product uuid, p_quantity integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_tenant_id uuid;
  v_seller_id uuid;
  v_stock integer;
  v_status text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication_required'; END IF;
  IF p_quantity < 0 OR p_quantity > 99 THEN RAISE EXCEPTION 'invalid_quantity'; END IF;

  IF p_quantity = 0 THEN
    DELETE FROM public.marketplace_cart_items ci
    USING public.marketplace_carts c
    WHERE ci.cart_id = c.id AND c.user_id = auth.uid() AND ci.product_id = p_product;
    RETURN true;
  END IF;

  SELECT ci.tenant_id, ci.seller_id INTO v_tenant_id, v_seller_id
  FROM public.marketplace_cart_items ci
  JOIN public.marketplace_carts c ON c.id = ci.cart_id
  WHERE c.user_id = auth.uid() AND ci.product_id = p_product
  FOR UPDATE OF ci;
  IF NOT FOUND THEN RAISE EXCEPTION 'cart_item_not_found'; END IF;

  IF v_tenant_id IS NOT NULL THEN
    SELECT CASE WHEN COALESCE(r.data->>'quantity','') ~ '^[0-9]+$' THEN (r.data->>'quantity')::integer ELSE NULL END,
      r.status
    INTO v_stock, v_status
    FROM public.records r
    JOIN public.tenants t ON t.id = r.tenant_id AND t.status = 'active'
    JOIN public.marketplace_sellers s ON s.tenant_id = t.id AND s.status = 'active'
    WHERE r.id = p_product AND r.tenant_id = v_tenant_id AND r.kind = 'product' AND r.is_public = true
      AND EXISTS (SELECT 1 FROM public.sites st WHERE st.tenant_id = t.id AND st.published IS NOT NULL);
    IF NOT FOUND THEN RAISE EXCEPTION 'product_unavailable'; END IF;
    IF v_stock IS NULL AND lower(COALESCE(v_status, '')) NOT IN ('en stock', 'disponible') THEN RAISE EXCEPTION 'product_unavailable'; END IF;
  ELSE
    SELECT ep.quantity, ep.status INTO v_stock, v_status
    FROM public.marketplace_external_products ep
    JOIN public.marketplace_sellers s ON s.id = ep.seller_id AND s.status = 'active'
    WHERE ep.id = p_product AND ep.seller_id = v_seller_id AND ep.status = 'published';
    IF NOT FOUND THEN RAISE EXCEPTION 'product_unavailable'; END IF;
  END IF;

  IF v_stock IS NOT NULL AND p_quantity > v_stock THEN RAISE EXCEPTION 'insufficient_stock'; END IF;

  UPDATE public.marketplace_cart_items ci
  SET quantity = p_quantity, updated_at = now()
  FROM public.marketplace_carts c
  WHERE ci.cart_id = c.id AND c.user_id = auth.uid() AND ci.product_id = p_product;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.marketplace_cart_get()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  u uuid := auth.uid();
  result jsonb;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'authentication_required'; END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'product_id', ci.product_id,
    'quantity', ci.quantity,
    'tenant_id', ci.tenant_id,
    'seller_id', ci.seller_id,
    'title', COALESCE(r.title, ep.title),
    'price', COALESCE(r.amount, NULLIF(r.data->>'price','')::numeric, ep.price),
    'currency', COALESCE(NULLIF(upper(trim(r.data->>'currency')),''), NULLIF(upper(trim(t.currency)),''), upper(ep.currency), 'XOF'),
    'image', COALESCE(r.data->>'image_url', r.data->>'image', ep.image_urls->>0, ''),
    'seller_name', COALESCE(t.name, s.store_name),
    'seller_slug', COALESCE(t.slug, s.store_slug),
    'source_type', CASE WHEN ci.tenant_id IS NULL THEN 'external' ELSE 'eloogo' END,
    'shipping_fee', COALESCE(s.shipping_fee, 0),
    'available_quantity', CASE WHEN ci.tenant_id IS NOT NULL
      THEN CASE WHEN COALESCE(r.data->>'quantity','') ~ '^[0-9]+$' THEN (r.data->>'quantity')::integer ELSE NULL END
      ELSE ep.quantity END,
    'available', CASE WHEN ci.tenant_id IS NOT NULL
      THEN CASE WHEN COALESCE(r.data->>'quantity','') ~ '^[0-9]+$' THEN (r.data->>'quantity')::integer > 0 ELSE lower(COALESCE(r.status,'')) IN ('en stock','disponible') END
      ELSE COALESCE(ep.quantity,0) > 0 END
  )), '[]'::jsonb)
  INTO result
  FROM public.marketplace_carts c
  JOIN public.marketplace_cart_items ci ON ci.cart_id = c.id
  LEFT JOIN public.records r ON r.id = ci.product_id AND r.kind = 'product'
  LEFT JOIN public.tenants t ON t.id = ci.tenant_id
  LEFT JOIN public.marketplace_external_products ep ON ep.id = ci.product_id
  LEFT JOIN public.marketplace_sellers s ON s.id = ci.seller_id OR s.tenant_id = ci.tenant_id
  WHERE c.user_id = u;
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.marketplace_seller_dashboard()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  s public.marketplace_sellers%rowtype;
  result jsonb;
  cur text;
BEGIN
  SELECT * INTO s
  FROM public.marketplace_sellers
  WHERE owner_user_id = auth.uid() AND status = 'active'
  LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'seller_account_not_active'; END IF;

  SELECT COALESCE(NULLIF(upper(trim(t.currency)), ''),
    (SELECT upper(ep.currency) FROM public.marketplace_external_products ep WHERE ep.seller_id = s.id LIMIT 1),
    'XOF')
  INTO cur
  FROM (SELECT 1) x
  LEFT JOIN public.tenants t ON t.id = s.tenant_id;

  SELECT jsonb_build_object(
    'seller', to_jsonb(s),
    'currency', cur,
    'products', (SELECT count(*) FROM public.marketplace_external_products WHERE seller_id = s.id)
      + CASE WHEN s.tenant_id IS NOT NULL THEN (SELECT count(*) FROM public.records WHERE tenant_id = s.tenant_id AND kind = 'product' AND is_public = true) ELSE 0 END,
    'pending_products', (SELECT count(*) FROM public.marketplace_external_products WHERE seller_id = s.id AND status = 'pending'),
    'orders', (SELECT count(*) FROM public.marketplace_seller_orders WHERE seller_id = s.id),
    'open_orders', (SELECT count(*) FROM public.marketplace_seller_orders WHERE seller_id = s.id AND status NOT IN ('delivered','cancelled')),
    'gross_sales', (SELECT COALESCE(sum(subtotal),0) FROM public.marketplace_seller_orders WHERE seller_id = s.id AND status = 'delivered' AND payment_status = 'paid'),
    'commission_total', (SELECT COALESCE(sum(commission_amount),0) FROM public.marketplace_seller_orders WHERE seller_id = s.id AND status = 'delivered' AND payment_status = 'paid'),
    'payouts_pending', (SELECT COALESCE(sum(amount),0) FROM public.marketplace_payouts WHERE seller_id = s.id AND status IN ('requested','approved','processing'))
  ) INTO result;
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.marketplace_seller_update_order(
  p_order uuid,
  p_status text,
  p_note text DEFAULT NULL::text,
  p_carrier text DEFAULT NULL::text,
  p_tracking text DEFAULT NULL::text,
  p_tracking_url text DEFAULT NULL::text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  parent_id uuid;
  old_status text;
  payment_status text;
  it record;
BEGIN
  IF p_status NOT IN ('confirmed','processing','ready_to_ship','shipped','delivered','cancelled') THEN RAISE EXCEPTION 'invalid_status'; END IF;
  SELECT so.status, so.marketplace_order_id, so.payment_status
  INTO old_status, parent_id, payment_status
  FROM public.marketplace_seller_orders so
  JOIN public.marketplace_sellers s ON s.id = so.seller_id
  WHERE so.id = p_order AND s.owner_user_id = auth.uid() AND s.status = 'active'
  FOR UPDATE OF so;
  IF NOT FOUND THEN RAISE EXCEPTION 'seller_order_not_found'; END IF;
  IF old_status IN ('delivered','cancelled') THEN RAISE EXCEPTION 'order_already_final'; END IF;
  IF p_status = 'cancelled' AND payment_status IN ('paid','awaiting_confirmation') THEN
    RAISE EXCEPTION 'payment_review_required';
  END IF;
  IF (old_status = 'pending' AND p_status NOT IN ('confirmed','cancelled'))
    OR (old_status = 'confirmed' AND p_status NOT IN ('processing','cancelled'))
    OR (old_status = 'processing' AND p_status NOT IN ('ready_to_ship','cancelled'))
    OR (old_status = 'ready_to_ship' AND p_status NOT IN ('shipped','cancelled'))
    OR (old_status = 'shipped' AND p_status <> 'delivered') THEN RAISE EXCEPTION 'invalid_order_transition'; END IF;
  IF p_status = 'shipped' AND (length(trim(COALESCE(p_carrier,''))) < 2 OR length(trim(COALESCE(p_tracking,''))) < 2) THEN
    RAISE EXCEPTION 'carrier_and_tracking_required';
  END IF;
  IF p_status = 'cancelled' THEN
    FOR it IN SELECT * FROM public.marketplace_order_items WHERE seller_order_id = p_order LOOP
      IF it.tenant_id IS NOT NULL THEN
        UPDATE public.records
        SET data = jsonb_set(data, '{quantity}', to_jsonb((COALESCE(NULLIF(trim(data->>'quantity'),'')::integer,0) + it.quantity)::text), true),
          status = CASE WHEN lower(COALESCE(status,'')) = 'rupture' THEN 'en stock' ELSE status END,
          updated_at = now()
        WHERE id = it.product_id AND tenant_id = it.tenant_id AND NULLIF(trim(data->>'quantity'),'') IS NOT NULL;
      ELSE
        UPDATE public.marketplace_external_products
        SET quantity = quantity + it.quantity, updated_at = now()
        WHERE id = it.product_id AND seller_id = it.seller_id;
      END IF;
    END LOOP;
  END IF;
  UPDATE public.marketplace_seller_orders
  SET status = p_status, seller_note = NULLIF(trim(COALESCE(p_note,'')),''), updated_at = now()
  WHERE id = p_order;
  IF p_status IN ('ready_to_ship','shipped','delivered') THEN
    INSERT INTO public.marketplace_shipments(seller_order_id,carrier,tracking_number,tracking_url,status,shipped_at,delivered_at,events,updated_at)
    VALUES (
      p_order,p_carrier,p_tracking,p_tracking_url,
      CASE WHEN p_status = 'ready_to_ship' THEN 'ready' WHEN p_status = 'shipped' THEN 'in_transit' ELSE 'delivered' END,
      CASE WHEN p_status IN ('shipped','delivered') THEN now() END,
      CASE WHEN p_status = 'delivered' THEN now() END,
      jsonb_build_array(jsonb_build_object('status',p_status,'at',now(),'note',NULLIF(trim(COALESCE(p_note,'')),''))),
      now()
    )
    ON CONFLICT(seller_order_id) DO UPDATE SET
      carrier = COALESCE(EXCLUDED.carrier, marketplace_shipments.carrier),
      tracking_number = COALESCE(EXCLUDED.tracking_number, marketplace_shipments.tracking_number),
      tracking_url = COALESCE(EXCLUDED.tracking_url, marketplace_shipments.tracking_url),
      status = EXCLUDED.status,
      shipped_at = COALESCE(EXCLUDED.shipped_at, marketplace_shipments.shipped_at),
      delivered_at = COALESCE(EXCLUDED.delivered_at, marketplace_shipments.delivered_at),
      events = marketplace_shipments.events || EXCLUDED.events,
      updated_at = now();
  ELSE
    UPDATE public.marketplace_shipments
    SET events = events || jsonb_build_array(jsonb_build_object('status',p_status,'at',now())),
      updated_at = now()
    WHERE seller_order_id = p_order;
  END IF;
  UPDATE public.marketplace_orders o SET status = CASE
    WHEN NOT EXISTS (SELECT 1 FROM public.marketplace_seller_orders so WHERE so.marketplace_order_id = parent_id AND so.status <> 'delivered') THEN 'delivered'
    WHEN NOT EXISTS (SELECT 1 FROM public.marketplace_seller_orders so WHERE so.marketplace_order_id = parent_id AND so.status NOT IN ('cancelled','delivered')) THEN 'cancelled'
    WHEN EXISTS (SELECT 1 FROM public.marketplace_seller_orders so WHERE so.marketplace_order_id = parent_id AND so.status IN ('shipped','delivered')) THEN 'partially_shipped'
    WHEN EXISTS (SELECT 1 FROM public.marketplace_seller_orders so WHERE so.marketplace_order_id = parent_id AND so.status IN ('confirmed','processing','ready_to_ship')) THEN 'processing'
    ELSE 'pending' END,
    updated_at = now()
  WHERE o.id = parent_id;
  RETURN true;
END;
$function$;

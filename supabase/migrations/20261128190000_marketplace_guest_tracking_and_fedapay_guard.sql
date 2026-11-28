-- Secure guest order tracking and guarded FedaPay eligibility for Marketplace.
-- Guest access uses the high-entropy checkout token already stored as an MD5 digest.
CREATE OR REPLACE FUNCTION public.marketplace_track_guest_order(
  p_order_number bigint,
  p_guest_token text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.marketplace_orders%rowtype;
  v_seller_orders jsonb;
BEGIN
  IF p_order_number IS NULL OR p_order_number <= 0
    OR length(trim(COALESCE(p_guest_token, ''))) < 36
    OR length(trim(COALESCE(p_guest_token, ''))) > 120
  THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_order
  FROM public.marketplace_orders
  WHERE order_number = p_order_number
    AND buyer_user_id IS NULL
    AND guest_token_hash = md5(trim(p_guest_token))
  LIMIT 1;

  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'order_number', so.order_number,
      'status', so.status,
      'created_at', so.created_at,
      'shipment', CASE WHEN sh.id IS NULL THEN NULL ELSE jsonb_build_object(
        'carrier', sh.carrier,
        'tracking_number', sh.tracking_number,
        'tracking_url', CASE WHEN sh.tracking_url ~* '^https://' THEN sh.tracking_url ELSE NULL END,
        'status', sh.status,
        'estimated_delivery_at', sh.estimated_delivery_at,
        'shipped_at', sh.shipped_at,
        'delivered_at', sh.delivered_at,
        'updated_at', sh.updated_at
      ) END,
      'items', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'title', oi.product_title,
          'image', CASE WHEN oi.product_image ~* '^https://' THEN oi.product_image ELSE NULL END,
          'quantity', oi.quantity
        ) ORDER BY oi.created_at)
        FROM public.marketplace_order_items oi
        WHERE oi.seller_order_id = so.id
      ), '[]'::jsonb)
    ) ORDER BY so.created_at
  ), '[]'::jsonb)
  INTO v_seller_orders
  FROM public.marketplace_seller_orders so
  LEFT JOIN public.marketplace_shipments sh ON sh.seller_order_id = so.id
  WHERE so.marketplace_order_id = v_order.id;

  RETURN jsonb_build_object(
    'order_number', v_order.order_number,
    'status', v_order.status,
    'payment_status', v_order.payment_status,
    'payment_method', v_order.payment_method,
    'currency', v_order.currency,
    'subtotal', v_order.subtotal,
    'shipping_total', v_order.shipping_total,
    'total', v_order.total,
    'created_at', v_order.created_at,
    'updated_at', v_order.updated_at,
    'seller_orders', v_seller_orders
  );
END;
$$;

REVOKE ALL ON FUNCTION public.marketplace_track_guest_order(bigint,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.marketplace_track_guest_order(bigint,text) TO anon, authenticated;

-- The guest checkout may create a FedaPay order only while the platform gateway
-- is explicitly visible, active, non-maintenance and last verified as connected.
DO $guest_payment$
DECLARE
  v_definition text;
  v_old text := 'IF p_payment_method <> ''cash_on_delivery'' THEN RAISE EXCEPTION ''payment_method_not_configured''; END IF;';
  v_new text := $guard$IF p_payment_method NOT IN ('cash_on_delivery','fedapay') THEN
    RAISE EXCEPTION 'payment_method_not_configured';
  END IF;
  IF p_payment_method = 'fedapay' AND (
    NOT EXISTS (SELECT 1 FROM public.platform_settings
      WHERE id = 1 AND payment_methods @> '{"fedapay":true}'::jsonb)
    OR NOT EXISTS (SELECT 1 FROM public.payment_providers
      WHERE id = 'fedapay' AND enabled = true AND account_status = 'active'
        AND maintenance = false AND api_status = 'connected')
  ) THEN
    RAISE EXCEPTION 'payment_method_not_configured';
  END IF;$guard$;
BEGIN
  v_definition := pg_get_functiondef('public.marketplace_checkout_guest(jsonb,text,text,text,jsonb,text,text,uuid,text)'::regprocedure);
  IF position(v_old in v_definition) = 0 THEN
    RAISE EXCEPTION 'guest_payment_guard_source_not_found';
  END IF;
  v_definition := replace(v_definition, v_old, v_new);
  v_old := 'VALUES (u,guest_hash,p_idempotency_key,cur,''cash_on_delivery'',''pending'',''pending'',trim(p_name),trim(p_phone),';
  v_new := 'VALUES (u,guest_hash,p_idempotency_key,cur,p_payment_method,''pending'',''pending'',trim(p_name),trim(p_phone),';
  IF position(v_old in v_definition) = 0 THEN
    RAISE EXCEPTION 'guest_payment_insert_source_not_found';
  END IF;
  v_definition := replace(v_definition, v_old, v_new);
  EXECUTE v_definition;
END
$guest_payment$;

-- Service-role-only lookup for creating a guest FedaPay intent. The bearer token
-- is verified inside PostgreSQL; only the minimum order fields are returned.
CREATE OR REPLACE FUNCTION public.marketplace_guest_order_payment_details(
  p_order_id uuid,
  p_guest_token text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.marketplace_orders%rowtype;
BEGIN
  IF p_order_id IS NULL OR length(trim(COALESCE(p_guest_token, ''))) < 36
    OR length(trim(COALESCE(p_guest_token, ''))) > 120
  THEN RETURN NULL; END IF;

  SELECT * INTO v_order
  FROM public.marketplace_orders
  WHERE id = p_order_id AND buyer_user_id IS NULL
    AND guest_token_hash = md5(trim(p_guest_token))
  LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;

  RETURN jsonb_build_object(
    'id', v_order.id,
    'order_number', v_order.order_number,
    'total', v_order.total,
    'currency', v_order.currency,
    'payment_method', v_order.payment_method,
    'payment_status', v_order.payment_status,
    'payment_reference', v_order.payment_reference,
    'status', v_order.status,
    'buyer_name', v_order.buyer_name,
    'guest_token_hash', v_order.guest_token_hash
  );
END;
$$;
REVOKE ALL ON FUNCTION public.marketplace_guest_order_payment_details(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.marketplace_guest_order_payment_details(uuid,text) TO service_role;

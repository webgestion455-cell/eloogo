-- Guest checkout is a separate, bearer-token protected entry point.
-- Existing authenticated orders keep their buyer_user_id and existing RLS policies.
ALTER TABLE public.marketplace_orders
  ALTER COLUMN buyer_user_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS guest_token_hash text;

CREATE UNIQUE INDEX IF NOT EXISTS marketplace_orders_guest_idempotency_key
  ON public.marketplace_orders (guest_token_hash, idempotency_key)
  WHERE guest_token_hash IS NOT NULL AND idempotency_key IS NOT NULL;

-- Reuse the production checkout's stock locks, price validation, seller splitting,
-- shipping calculation and order item snapshots. Only buyer identity/idempotency
-- are changed for the guest entry point.
DO $guest_checkout$
DECLARE
  v_definition text;
BEGIN
  v_definition := pg_get_functiondef('public.marketplace_checkout(jsonb,text,text,text,jsonb,text,text)'::regprocedure);
  v_definition := replace(v_definition,
    'CREATE OR REPLACE FUNCTION public.marketplace_checkout(',
    'CREATE OR REPLACE FUNCTION public.marketplace_checkout_guest(');
  v_definition := replace(v_definition,
    'p_payment_method text, p_note text DEFAULT NULL::text)',
    'p_payment_method text, p_guest_token text, p_idempotency_key uuid, p_note text DEFAULT NULL::text)');
  v_definition := replace(v_definition,
    'u uuid := auth.uid();',
    'u uuid := NULL; guest_hash text; existing_order public.marketplace_orders%rowtype;');
  v_definition := replace(v_definition,
    'IF u IS NULL THEN RAISE EXCEPTION ''authentication_required''; END IF;',
    'IF length(trim(COALESCE(p_guest_token, ''''))) < 36 OR length(trim(COALESCE(p_guest_token, ''''))) > 120 THEN RAISE EXCEPTION ''invalid_guest_token''; END IF;
  IF p_idempotency_key IS NULL THEN RAISE EXCEPTION ''idempotency_key_required''; END IF;
  guest_hash := md5(p_guest_token);
  SELECT * INTO existing_order FROM public.marketplace_orders
    WHERE guest_token_hash = guest_hash AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    RETURN jsonb_build_object(''order_id'',existing_order.id,''order_number'',existing_order.order_number,
      ''seller_orders'',(SELECT count(*) FROM public.marketplace_seller_orders WHERE marketplace_order_id=existing_order.id),
      ''currency'',existing_order.currency,''subtotal'',existing_order.subtotal,''shipping'',existing_order.shipping_total,''total'',existing_order.total);
  END IF;');
  v_definition := replace(v_definition,
    'buyer_user_id,currency,payment_method,payment_status,status,buyer_name,buyer_phone,buyer_email,shipping_address,buyer_note',
    'buyer_user_id,guest_token_hash,idempotency_key,currency,payment_method,payment_status,status,buyer_name,buyer_phone,buyer_email,shipping_address,buyer_note');
  v_definition := regexp_replace(v_definition,
    'VALUES\s*\(\s*u\s*,\s*cur\s*,\s*''cash_on_delivery''',
    'VALUES (u,guest_hash,p_idempotency_key,cur,''cash_on_delivery''');
  IF v_definition NOT LIKE '%guest_token_hash,idempotency_key,currency%' THEN
    RAISE EXCEPTION 'guest_checkout_insert_columns_transform_failed';
  END IF;
  IF v_definition NOT LIKE '%VALUES (u,guest_hash,p_idempotency_key,cur,%' THEN
    RAISE EXCEPTION 'guest_checkout_insert_values_transform_failed';
  END IF;
  EXECUTE v_definition;
END
$guest_checkout$;

REVOKE ALL ON FUNCTION public.marketplace_checkout_guest(jsonb,text,text,text,jsonb,text,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.marketplace_checkout_guest(jsonb,text,text,text,jsonb,text,text,uuid,text) TO anon, authenticated;

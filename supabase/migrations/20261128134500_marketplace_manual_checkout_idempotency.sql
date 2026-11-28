-- Idempotent, server-priced Marketplace checkout using the existing manual cash-on-delivery flow.
-- No payment gateway is invoked and no payment is marked as paid.
CREATE OR REPLACE FUNCTION public.marketplace_checkout_manual_idempotent(
  p_items jsonb,
  p_name text,
  p_phone text,
  p_email text,
  p_address jsonb,
  p_note text,
  p_idempotency_key uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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
    v_result := public.marketplace_checkout(
      p_items, p_name, p_phone, p_email, p_address,
      'cash_on_delivery', p_note
    );
    v_order_id := (v_result->>'order_id')::uuid;

    UPDATE public.marketplace_orders
    SET idempotency_key = p_idempotency_key,
        payment_method = 'cash_on_delivery',
        payment_status = 'pending',
        updated_at = now()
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
$$;

REVOKE ALL ON FUNCTION public.marketplace_checkout_manual_idempotent(jsonb,text,text,text,jsonb,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marketplace_checkout_manual_idempotent(jsonb,text,text,text,jsonb,text,uuid) TO authenticated;

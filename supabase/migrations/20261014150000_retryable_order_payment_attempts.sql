-- Preserve the order when a provider payment attempt is cancelled so the customer can retry.
CREATE OR REPLACE FUNCTION public.mark_order_payment_cancelled(
  p_order uuid,
  p_tracking_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_order record;
BEGIN
  SELECT o.id, o.status, o.payment_status, o.payment_method
    INTO v_order
    FROM public.orders o
   WHERE o.id = p_order
     AND o.tracking_token = p_tracking_token
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'paymentStatus', 'not_found');
  END IF;
  IF v_order.payment_status = 'paid' THEN
    RETURN jsonb_build_object('ok', false, 'paymentStatus', 'paid');
  END IF;
  IF v_order.status = 'cancelled' THEN
    RETURN jsonb_build_object('ok', false, 'paymentStatus', 'cancelled');
  END IF;
  IF v_order.payment_method NOT IN ('card', 'mobile_money') THEN
    RETURN jsonb_build_object('ok', false, 'paymentStatus', coalesce(v_order.payment_status, 'unpaid'));
  END IF;

  UPDATE public.orders
     SET payment_status = 'cancelled',
         updated_at = now()
   WHERE id = p_order
     AND tracking_token = p_tracking_token
     AND status <> 'cancelled'
     AND payment_status IS DISTINCT FROM 'paid';

  RETURN jsonb_build_object('ok', true, 'paymentStatus', 'cancelled');
END;
$function$;

REVOKE ALL ON FUNCTION public.mark_order_payment_cancelled(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_order_payment_cancelled(uuid, text) TO service_role;

-- Reliable restaurant delivery state, public tracking details and atomic payment cancellation.
CREATE OR REPLACE FUNCTION public.driver_set_status(p_order uuid, p_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_order record;
BEGIN
  SELECT o.id, o.tenant_id, o.type, o.status, d.user_id AS driver_user
    INTO v_order
    FROM public.orders o
    LEFT JOIN public.drivers d ON d.id = o.driver_id
   WHERE o.id = p_order;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found';
  END IF;

  IF NOT (
    v_order.driver_user = auth.uid()
    OR public.has_tenant_permission(v_order.tenant_id, 'delivery.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  IF v_order.type <> 'delivery' THEN
    RAISE EXCEPTION 'not_delivery_order';
  END IF;

  IF p_status = 'out_for_delivery' THEN
    IF v_order.status NOT IN ('ready', 'out_for_delivery') THEN
      RAISE EXCEPTION 'invalid_transition';
    END IF;
  ELSIF p_status = 'delivered' THEN
    IF v_order.status NOT IN ('out_for_delivery', 'delivered') THEN
      RAISE EXCEPTION 'invalid_transition';
    END IF;
  ELSE
    RAISE EXCEPTION 'invalid_status';
  END IF;

  UPDATE public.orders
     SET status = p_status, updated_at = now()
   WHERE id = p_order;
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_driver_location(p_order uuid, p_lat double precision, p_lng double precision)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_order record;
BEGIN
  SELECT o.id, o.tenant_id, o.status, d.user_id AS driver_user
    INTO v_order
    FROM public.orders o
    LEFT JOIN public.drivers d ON d.id = o.driver_id
   WHERE o.id = p_order;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found';
  END IF;

  IF NOT (
    v_order.driver_user = auth.uid()
    OR public.has_tenant_permission(v_order.tenant_id, 'delivery.manage')
  ) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  IF v_order.status <> 'out_for_delivery' THEN
    RAISE EXCEPTION 'delivery_not_started';
  END IF;

  IF p_lat IS NULL OR p_lng IS NULL OR p_lat NOT BETWEEN -90 AND 90 OR p_lng NOT BETWEEN -180 AND 180 THEN
    RAISE EXCEPTION 'invalid_coordinates';
  END IF;

  UPDATE public.orders
     SET driver_lat = p_lat,
         driver_lng = p_lng,
         driver_updated_at = now(),
         updated_at = now(),
         driver_path = (
           CASE
             WHEN jsonb_array_length(coalesce(driver_path, '[]'::jsonb)) >= 300
               THEN coalesce(driver_path, '[]'::jsonb) - 0
             ELSE coalesce(driver_path, '[]'::jsonb)
           END
         ) || jsonb_build_array(jsonb_build_array(p_lat, p_lng))
   WHERE id = p_order;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_order_tracking(p_token text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'number', o.number,
    'type', o.type,
    'status', o.status,
    'payment_status', coalesce(o.payment_status, 'unpaid'),
    'payment_method', coalesce(o.payment_method, 'cash'),
    'payment_mode', o.payment_mode,
    'payment_reference', o.payment_reference,
    'items', o.items,
    'total', o.total,
    'currency', t.currency,
    'restaurant', t.name,
    'slug', t.slug,
    'restaurant_phone', t.phone,
    'customer_name', o.customer_name,
    'customer_phone', o.customer_phone,
    'created_at', o.created_at,
    'updated_at', o.updated_at,
    'dest_lat', o.dest_lat,
    'dest_lng', o.dest_lng,
    'delivery_address', o.delivery_address,
    'driver_name', d.name,
    'driver_phone', d.phone,
    'driver_lat', o.driver_lat,
    'driver_lng', o.driver_lng,
    'driver_path', coalesce(o.driver_path, '[]'::jsonb),
    'driver_updated_at', o.driver_updated_at
  )
  FROM public.orders o
  JOIN public.tenants t ON t.id = o.tenant_id
  LEFT JOIN public.drivers d ON d.id = o.driver_id
  WHERE o.tracking_token = p_token;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_pending_restaurant_order(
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
  v_cancelled record;
  v_loyalty_rate numeric := 0.01;
  v_points integer := 0;
BEGIN
  SELECT o.id, o.tenant_id, o.customer_id, o.total, o.status,
         o.payment_status, o.payment_method, t.settings
    INTO v_order
    FROM public.orders o
    JOIN public.tenants t ON t.id = o.tenant_id
   WHERE o.id = p_order
     AND o.tracking_token = p_tracking_token;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'paymentStatus', 'not_found');
  END IF;

  IF v_order.payment_status = 'paid' THEN
    RETURN jsonb_build_object('ok', false, 'paymentStatus', 'paid');
  END IF;

  IF v_order.payment_status = 'cancelled' OR v_order.status = 'cancelled' THEN
    RETURN jsonb_build_object('ok', true, 'paymentStatus', 'cancelled');
  END IF;

  IF v_order.payment_method NOT IN ('mobile_money', 'card') THEN
    RETURN jsonb_build_object('ok', false, 'paymentStatus', coalesce(v_order.payment_status, 'unpaid'));
  END IF;

  UPDATE public.orders
     SET status = 'cancelled',
         payment_status = 'cancelled',
         updated_at = now()
   WHERE id = p_order
     AND tracking_token = p_tracking_token
     AND payment_status IN ('unpaid', 'pending', 'failed')
     AND status <> 'cancelled'
  RETURNING customer_id, total, tenant_id INTO v_cancelled;

  IF NOT FOUND THEN
    SELECT payment_status INTO v_order FROM public.orders WHERE id = p_order;
    RETURN jsonb_build_object('ok', false, 'paymentStatus', coalesce(v_order.payment_status, 'not_found'));
  END IF;

  -- place_order records customer aggregates when the order is created. Reverse those
  -- aggregates exactly once when an online checkout is definitively cancelled.
  IF v_cancelled.customer_id IS NOT NULL THEN
    BEGIN
      v_loyalty_rate := coalesce(nullif(v_order.settings->>'loyalty_rate', '')::numeric, 0.01);
    EXCEPTION WHEN OTHERS THEN
      v_loyalty_rate := 0.01;
    END;
    v_points := floor(coalesce(v_cancelled.total, 0) * v_loyalty_rate);

    UPDATE public.customers
       SET orders_count = greatest(0, coalesce(orders_count, 0) - 1),
           total_spent = greatest(0, coalesce(total_spent, 0) - coalesce(v_cancelled.total, 0)),
           points = greatest(0, coalesce(points, 0) - v_points)
     WHERE id = v_cancelled.customer_id;
  END IF;

  RETURN jsonb_build_object('ok', true, 'paymentStatus', 'cancelled');
END;
$function$;

REVOKE ALL ON FUNCTION public.cancel_pending_restaurant_order(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_pending_restaurant_order(uuid, text) TO service_role;

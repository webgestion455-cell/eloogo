-- Expose only the order UUID already protected by the unguessable tracking token,
-- so the public tracking page can request a server-side address geocode retry.
CREATE OR REPLACE FUNCTION public.get_order_tracking(p_token text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'id', o.id,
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
    'locale', coalesce(t.locale, 'fr'),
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

NOTIFY pgrst, 'reload schema';

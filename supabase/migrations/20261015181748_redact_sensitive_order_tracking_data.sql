-- Reduce data exposed by bearer-token public order tracking.
-- The tracking token remains the capability to view the public status, but must
-- not expose customer contact/address, payment references, or driver history.
create or replace function public.get_order_tracking(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $function$
  select jsonb_build_object(
    'id', o.id,
    'number', o.number,
    'type', o.type,
    'status', o.status,
    'payment_status', coalesce(o.payment_status, 'unpaid'),
    'payment_method', coalesce(o.payment_method, 'cash'),
    'payment_mode', o.payment_mode,
    'items', o.items,
    'total', o.total,
    'currency', t.currency,
    'locale', coalesce(t.locale, 'fr'),
    'restaurant', t.name,
    'slug', t.slug,
    'restaurant_phone', t.phone,
    'customer_name', o.customer_name,
    'created_at', o.created_at,
    'updated_at', o.updated_at,
    'driver_name', case when o.status = 'out_for_delivery' then d.name else null end,
    'driver_lat', case when o.status = 'out_for_delivery' then o.driver_lat else null end,
    'driver_lng', case when o.status = 'out_for_delivery' then o.driver_lng else null end,
    'driver_updated_at', case when o.status = 'out_for_delivery' then o.driver_updated_at else null end
  )
  from public.orders o
  join public.tenants t on t.id = o.tenant_id
  left join public.drivers d on d.id = o.driver_id
  where o.tracking_token = p_token
    and length(coalesce(p_token, '')) = 32
    and p_token ~ '^[0-9a-fA-F]{32}$';
$function$;

revoke all on function public.get_order_tracking(text) from public;
revoke all on function public.get_order_tracking(text) from anon;
grant execute on function public.get_order_tracking(text) to anon, authenticated;

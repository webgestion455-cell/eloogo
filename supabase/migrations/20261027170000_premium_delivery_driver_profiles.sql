-- Professional courier profiles for public order tracking.
alter table public.drivers
  add column if not exists avatar_path text;

-- Publicly readable profile photos are intentionally limited to this bucket.
-- Uploads/deletes remain restricted to members authorized to manage deliveries
-- within the tenant represented by the first path segment.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('driver-avatars', 'driver-avatars', true, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = true,
  file_size_limit = 3145728,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "Tenant delivery managers upload driver avatars" on storage.objects;
create policy "Tenant delivery managers upload driver avatars"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'driver-avatars'
  and (storage.foldername(storage.objects.name))[1] ~ '^[0-9a-fA-F-]{36}$'
  and (storage.foldername(storage.objects.name))[2] ~ '^[0-9a-fA-F-]{36}$'
  and exists (
    select 1
    from public.drivers d
    join public.tenants t on t.id = d.tenant_id
    join public.tenant_members tm on tm.tenant_id = t.id and tm.user_id = auth.uid()
    join public.role_permissions rp on rp.sector = t.sector and rp.role = tm.role and rp.permission = 'delivery.manage'
    where d.tenant_id::text = (storage.foldername(storage.objects.name))[1]
      and d.id::text = (storage.foldername(storage.objects.name))[2]
      and t.status = 'active'
  )
);

drop policy if exists "Tenant delivery managers update driver avatars" on storage.objects;
create policy "Tenant delivery managers update driver avatars"
on storage.objects for update to authenticated
using (
  bucket_id = 'driver-avatars'
  and exists (
    select 1
    from public.drivers d
    join public.tenants t on t.id = d.tenant_id
    join public.tenant_members tm on tm.tenant_id = t.id and tm.user_id = auth.uid()
    join public.role_permissions rp on rp.sector = t.sector and rp.role = tm.role and rp.permission = 'delivery.manage'
    where d.tenant_id::text = (storage.foldername(storage.objects.name))[1]
      and d.id::text = (storage.foldername(storage.objects.name))[2]
      and t.status = 'active'
  )
)
with check (
  bucket_id = 'driver-avatars'
  and exists (
    select 1
    from public.drivers d
    join public.tenants t on t.id = d.tenant_id
    join public.tenant_members tm on tm.tenant_id = t.id and tm.user_id = auth.uid()
    join public.role_permissions rp on rp.sector = t.sector and rp.role = tm.role and rp.permission = 'delivery.manage'
    where d.tenant_id::text = (storage.foldername(storage.objects.name))[1]
      and d.id::text = (storage.foldername(storage.objects.name))[2]
      and t.status = 'active'
  )
);

drop policy if exists "Tenant delivery managers delete driver avatars" on storage.objects;
create policy "Tenant delivery managers delete driver avatars"
on storage.objects for delete to authenticated
using (
  bucket_id = 'driver-avatars'
  and exists (
    select 1
    from public.drivers d
    join public.tenants t on t.id = d.tenant_id
    join public.tenant_members tm on tm.tenant_id = t.id and tm.user_id = auth.uid()
    join public.role_permissions rp on rp.sector = t.sector and rp.role = tm.role and rp.permission = 'delivery.manage'
    where d.tenant_id::text = (storage.foldername(storage.objects.name))[1]
      and d.id::text = (storage.foldername(storage.objects.name))[2]
      and t.status = 'active'
  )
);

-- Public tracking remains a capability-token endpoint: expose only the assigned
-- courier's name, contact, public avatar path and current position while en route.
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
    'driver_phone', case when o.status = 'out_for_delivery' then d.phone else null end,
    'driver_avatar_path', case when o.status = 'out_for_delivery' then d.avatar_path else null end,
    'dest_lat', case when o.status = 'out_for_delivery' then o.dest_lat else null end,
    'dest_lng', case when o.status = 'out_for_delivery' then o.dest_lng else null end,
    'driver_lat', case when o.status = 'out_for_delivery' then o.driver_lat else null end,
    'driver_lng', case when o.status = 'out_for_delivery' then o.driver_lng else null end,
    'driver_path', '[]'::jsonb,
    'driver_updated_at', case when o.status = 'out_for_delivery' then o.driver_updated_at else null end
  )
  from public.orders o
  join public.tenants t on t.id = o.tenant_id
  left join public.drivers d on d.id = o.driver_id and d.tenant_id = o.tenant_id
  where o.tracking_token = p_token
    and length(coalesce(p_token, '')) = 32
    and p_token ~ '^[0-9a-fA-F]{32}$';
$function$;

revoke all on function public.get_order_tracking(text) from public;
revoke all on function public.get_order_tracking(text) from anon;
grant execute on function public.get_order_tracking(text) to anon, authenticated;

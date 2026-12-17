create or replace function public.get_public_platform_stats()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'businesses', (select count(*) from public.tenants where status = 'active'),
    'published_sites', (select count(*) from public.sites s join public.tenants t on t.id = s.tenant_id
                        where t.status = 'active' and s.published_at is not null),
    'sectors', (select count(distinct sector) from public.tenants where status = 'active'),
    'orders', (select count(*) from public.orders o join public.tenants t on t.id = o.tenant_id
               where t.status = 'active')
  );
$$;
revoke all on function public.get_public_platform_stats() from public;
grant execute on function public.get_public_platform_stats() to anon, authenticated;
comment on function public.get_public_platform_stats() is
  'Aggregate-only marketing counters (no tenant data, no amounts). Safe for anonymous callers.';

-- Public ElooGo Marketplace catalogue, reusing the existing tenant product records.
-- Only active tenants with a published public site and explicitly public products are exposed.
create or replace function public.get_marketplace_catalog(
  p_search text default null,
  p_category text default null,
  p_limit integer default 48,
  p_offset integer default 0
)
returns table (
  product_id uuid,
  tenant_id uuid,
  tenant_name text,
  tenant_slug text,
  title text,
  amount numeric,
  currency text,
  category text,
  image_url text,
  description text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    r.id,
    t.id,
    t.name,
    t.slug,
    r.title,
    r.amount,
    coalesce(nullif(r.data->>'currency', ''), nullif(t.currency, ''), 'XOF'),
    nullif(r.data->>'category', ''),
    coalesce(nullif(r.data->>'image_url', ''), nullif(r.data->>'image', '')),
    left(coalesce(r.data->>'description', ''), 500),
    r.created_at
  from public.records r
  join public.tenants t on t.id = r.tenant_id
  where r.kind = 'product'
    and r.is_public is true
    and t.status = 'active'
    and exists (
      select 1 from public.sites s
      where s.tenant_id = t.id
        and s.published is not null
    )
    and (
      nullif(trim(p_search), '') is null
      or r.title ilike '%' || left(trim(p_search), 100) || '%'
      or coalesce(r.data->>'description', '') ilike '%' || left(trim(p_search), 100) || '%'
      or coalesce(t.name, '') ilike '%' || left(trim(p_search), 100) || '%'
    )
    and (
      nullif(trim(p_category), '') is null
      or lower(coalesce(r.data->>'category', '')) = lower(trim(p_category))
    )
  order by r.created_at desc
  limit greatest(1, least(coalesce(p_limit, 48), 100))
  offset greatest(0, least(coalesce(p_offset, 0), 10000));
$$;

revoke all on function public.get_marketplace_catalog(text, text, integer, integer) from public;
grant execute on function public.get_marketplace_catalog(text, text, integer, integer) to anon, authenticated;

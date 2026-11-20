create table if not exists public.delivery_route_cache (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  route_key text not null,
  destination_lat double precision not null,
  destination_lng double precision not null,
  vehicle text not null,
  route_distance_m integer not null check (route_distance_m >= 0),
  route_duration_ms bigint not null check (route_duration_ms >= 0),
  route_geometry jsonb,
  provider_key text not null,
  source_metadata jsonb not null default '{}'::jsonb,
  fetched_at timestamptz not null default now(),
  expires_at timestamptz not null,
  unique (tenant_id, route_key)
);
create index if not exists delivery_route_cache_expiry_idx
  on public.delivery_route_cache(expires_at);
alter table public.delivery_route_cache enable row level security;
revoke all on public.delivery_route_cache from anon, authenticated;
grant all on public.delivery_route_cache to service_role;

-- Recover jobs abandoned by a Worker restart and keep the scheduled queue retry-safe.
create or replace function public.claim_smart_delivery_jobs(p_limit integer default 10)
returns setof public.delivery_engine_jobs
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_limit < 1 or p_limit > 20 then
    raise exception 'invalid_job_batch_size' using errcode = '22023';
  end if;
  return query
  with due as (
    select id
      from public.delivery_engine_jobs
     where (status in ('pending','retry') and run_after <= now())
        or (status='processing' and locked_at < now() - interval '15 minutes')
     order by run_after nulls first, created_at
     for update skip locked
     limit p_limit
  )
  update public.delivery_engine_jobs j
     set status='processing',
         attempts=j.attempts+1,
         locked_at=now(),
         lock_token=gen_random_uuid(),
         updated_at=now()
    from due
   where j.id=due.id
  returning j.*;
end;
$$;
revoke all on function public.claim_smart_delivery_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_smart_delivery_jobs(integer) to service_role;

-- Queue safe Smart Delivery refreshes when a tenant changes pricing or transport settings.
create or replace function public.enqueue_smart_delivery_profile_refresh()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job_type text;
begin
  if new.default_vehicle is distinct from old.default_vehicle then
    v_job_type := 'refresh_zones';
  elsif new.pricing_config is distinct from old.pricing_config then
    v_job_type := 'refresh_pricing';
  else
    return new;
  end if;

  insert into public.delivery_engine_jobs(tenant_id, job_type, payload)
  values (new.tenant_id, v_job_type, jsonb_build_object('reason','tenant_configuration_changed'))
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function public.enqueue_smart_delivery_profile_refresh() from public, anon, authenticated;
drop trigger if exists enqueue_smart_delivery_profile_refresh on public.delivery_profiles;
create trigger enqueue_smart_delivery_profile_refresh
after update of pricing_config, default_vehicle on public.delivery_profiles
for each row execute function public.enqueue_smart_delivery_profile_refresh();

create or replace function public.request_smart_delivery_refresh(p_tenant_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.has_tenant_permission(p_tenant_id, 'delivery.manage') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.delivery_engine_jobs(tenant_id, job_type, payload)
  values (p_tenant_id, 'initialize', jsonb_build_object('reason','manual_refresh_requested'))
  on conflict do nothing;
  return true;
end;
$$;
revoke all on function public.request_smart_delivery_refresh(uuid) from public, anon;
grant execute on function public.request_smart_delivery_refresh(uuid) to authenticated;

drop trigger if exists tenants_smart_delivery_address_update on public.tenants;
create trigger tenants_smart_delivery_address_update
after update of address, city, country, currency on public.tenants
for each row
when (new.sector in ('restaurant','commerce'))
execute function public.enqueue_smart_delivery_for_tenant();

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

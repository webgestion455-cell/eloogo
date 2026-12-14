create or replace function public.auto_generate_smart_delivery_zones()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if new.status='ready'
     and new.origin_lat is not null
     and new.origin_lng is not null then
    if tg_op='INSERT' then
      perform public.generate_smart_delivery_zones_for_profile(new.tenant_id);
    elsif old.status is distinct from new.status
       or old.origin_lat is distinct from new.origin_lat
       or old.origin_lng is distinct from new.origin_lng
       or old.currency is distinct from new.currency
       or old.default_vehicle is distinct from new.default_vehicle then
      perform public.generate_smart_delivery_zones_for_profile(new.tenant_id);
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.refresh_smart_delivery_zones()
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  r record;
  v_total integer := 0;
begin
  for r in
    select p.tenant_id
      from public.delivery_profiles p
      join public.tenants t on t.id=p.tenant_id
     where t.status='active'
       and t.sector in ('restaurant','commerce','fashion')
       and p.status='ready'
       and p.origin_lat is not null
       and p.origin_lng is not null
  loop
    v_total := v_total + public.generate_smart_delivery_zones_for_profile(r.tenant_id);
  end loop;
  return v_total;
end;
$$;

do $$
begin
  if not exists (
    select 1 from cron.job where jobname='eloogo-delivery-zone-refresh'
  ) then
    perform cron.schedule(
      'eloogo-delivery-zone-refresh',
      '15 3 * * 1',
      'select public.refresh_smart_delivery_zones();'
    );
  end if;
end;
$$;
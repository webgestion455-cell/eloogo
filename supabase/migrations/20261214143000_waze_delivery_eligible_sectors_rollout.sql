create or replace function public.enqueue_smart_delivery_for_tenant()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if new.sector in ('restaurant','commerce','fashion') then
    if new.sector in ('commerce','fashion')
       and not ('delivery'=any(coalesce(new.enabled_modules,array[]::text[]))) then
      update public.tenants
         set enabled_modules=array_append(coalesce(enabled_modules,array[]::text[]),'delivery')
       where id=new.id;
    end if;

    insert into public.delivery_profiles(tenant_id,status,currency,locality,source_metadata)
    values (
      new.id,'queued',coalesce(nullif(new.currency,''),'XOF'),new.city,
      jsonb_build_object(
        'address_present',nullif(trim(coalesce(new.address,'')),'') is not null,
        'country_present',nullif(trim(coalesce(new.country,'')),'') is not null,
        'sector',new.sector
      )
    )
    on conflict (tenant_id) do nothing;

    update public.delivery_profiles
       set status=case when status='disabled' then status else 'queued' end,
           currency=coalesce(nullif(new.currency,''),currency),
           locality=coalesce(new.city,locality),
           updated_at=now()
     where tenant_id=new.id and status<>'disabled';

    insert into public.delivery_engine_jobs(tenant_id,job_type,payload)
    select new.id,'initialize',jsonb_build_object('reason','eligible_sector_tenant_updated','sector',new.sector)
    where not exists (
      select 1 from public.delivery_engine_jobs j
       where j.tenant_id=new.id and j.job_type='initialize'
         and j.status in ('pending','running')
    );
  end if;
  return new;
end;
$function$;

insert into public.delivery_profiles(tenant_id,status,currency,locality,source_metadata)
select t.id,'queued',coalesce(nullif(t.currency,''),'XOF'),t.city,
       jsonb_build_object(
         'address_present',nullif(trim(coalesce(t.address,'')),'') is not null,
         'country_present',nullif(trim(coalesce(t.country,'')),'') is not null,
         'sector',t.sector,
         'rollout','waze_delivery_rollout_20261214'
       )
  from public.tenants t
 where t.status='active'
   and t.sector in ('restaurant','commerce','fashion')
   and 'delivery'=any(coalesce(t.enabled_modules,array[]::text[]))
on conflict (tenant_id) do nothing;

insert into public.delivery_engine_jobs(tenant_id,job_type,payload)
select p.tenant_id,'initialize',
       jsonb_build_object('reason','eligible_sector_delivery_rollout','sector',t.sector)
  from public.delivery_profiles p
  join public.tenants t on t.id=p.tenant_id
 where t.status='active'
   and t.sector in ('restaurant','commerce','fashion')
   and 'delivery'=any(coalesce(t.enabled_modules,array[]::text[]))
   and p.status<>'disabled'
   and (p.status<>'ready' or not exists (
     select 1 from public.delivery_zones z
      where z.tenant_id=p.tenant_id and z.zone_kind='isochrone'
        and z.geometry_geojson is not null and z.active=true
   ))
   and not exists (
     select 1 from public.delivery_engine_jobs j
      where j.tenant_id=p.tenant_id and j.job_type='initialize'
        and j.status in ('pending','running')
   );

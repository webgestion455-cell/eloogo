-- Superadmin controls for Smart Delivery providers and country availability.
create table if not exists public.delivery_country_policies (
  country_code text primary key check (country_code ~ '^[A-Z]{2}$'),
  enabled boolean not null default true,
  max_distance_km numeric(10,2),
  max_delivery_fee numeric(14,2),
  settings jsonb not null default '{}'::jsonb,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  constraint delivery_country_max_distance_check check (max_distance_km is null or max_distance_km > 0),
  constraint delivery_country_max_fee_check check (max_delivery_fee is null or max_delivery_fee >= 0)
);
create table if not exists public.delivery_provider_settings (
  provider_key text primary key,
  enabled boolean not null default true,
  status text not null default 'not_configured' check (status in ('not_configured','healthy','degraded','disabled')),
  public_config jsonb not null default '{}'::jsonb,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
alter table public.delivery_country_policies enable row level security;
alter table public.delivery_provider_settings enable row level security;
revoke all on public.delivery_country_policies, public.delivery_provider_settings from anon, authenticated;
grant all on public.delivery_country_policies, public.delivery_provider_settings to service_role;

insert into public.delivery_provider_settings(provider_key,enabled,status,public_config)
values ('open_source_estimate',true,'healthy','{"method":"geodesic_speed_model","paid_api_required":false}'::jsonb)
on conflict (provider_key) do update set enabled=true,status='healthy',public_config=excluded.public_config,updated_at=now();

create or replace function public.admin_get_smart_delivery_overview()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profiles jsonb;
  v_countries jsonb;
  v_providers jsonb;
  v_economic jsonb;
  v_summary jsonb;
begin
  if not public.has_role(auth.uid(), 'admin') or coalesce(auth.jwt()->>'aal','') <> 'aal2' then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.updated_at desc), '[]'::jsonb)
    into v_profiles
    from (
      select p.tenant_id, t.name as tenant_name, t.slug, t.sector, t.country, t.currency,
             p.status, p.management_mode, p.provider_key, p.provider_status,
             p.country_code, p.locality, p.origin_lat, p.origin_lng,
             p.last_geocoded_at, p.last_zone_refresh_at, p.last_pricing_refresh_at,
             p.last_error_code, p.last_error_at, p.updated_at,
             (select count(*) from public.delivery_zones z where z.tenant_id=p.tenant_id and z.geometry_geojson is not null) as zone_count,
             (select count(*) from public.delivery_engine_jobs j where j.tenant_id=p.tenant_id and j.status='failed') as failed_jobs
        from public.delivery_profiles p
        join public.tenants t on t.id=p.tenant_id
       where t.status <> 'deleted'
       order by p.updated_at desc
       limit 500
    ) x;

  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.country_code), '[]'::jsonb)
    into v_countries
    from public.delivery_country_policies x;

  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.provider_key), '[]'::jsonb)
    into v_providers
    from public.delivery_provider_settings x;

  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.fetched_at desc), '[]'::jsonb)
    into v_economic
    from (
      select country_code, region_code, metric, value, unit, currency, source_name, source_url,
             observed_at, fetched_at, freshness_seconds, confidence
        from public.delivery_economic_observations
       order by fetched_at desc
       limit 200
    ) x;

  select jsonb_build_object(
    'total', count(*),
    'ready', count(*) filter (where status='ready'),
    'needs_configuration', count(*) filter (where status='needs_configuration'),
    'degraded', count(*) filter (where status='degraded'),
    'failed', count(*) filter (where status='failed')
  ) into v_summary from public.delivery_profiles;

  return jsonb_build_object('profiles',v_profiles,'countries',v_countries,'providers',v_providers,'economic_observations',v_economic,'summary',v_summary);
end;
$$;
revoke all on function public.admin_get_smart_delivery_overview() from public, anon;
grant execute on function public.admin_get_smart_delivery_overview() to authenticated;

create or replace function public.admin_update_delivery_country_policy(
  p_country_code text,
  p_enabled boolean,
  p_max_distance_km numeric default null,
  p_max_delivery_fee numeric default null,
  p_settings jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_role(auth.uid(), 'admin') or coalesce(auth.jwt()->>'aal','') <> 'aal2' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_country_code !~ '^[A-Z]{2}$' or p_max_distance_km is not null and p_max_distance_km <= 0
     or p_max_delivery_fee is not null and p_max_delivery_fee < 0 then
    raise exception 'invalid_country_policy' using errcode = '22023';
  end if;
  insert into public.delivery_country_policies(country_code,enabled,max_distance_km,max_delivery_fee,settings,updated_by,updated_at)
  values (p_country_code,p_enabled,p_max_distance_km,p_max_delivery_fee,coalesce(p_settings,'{}'::jsonb),auth.uid(),now())
  on conflict (country_code) do update
    set enabled=excluded.enabled,max_distance_km=excluded.max_distance_km,
        max_delivery_fee=excluded.max_delivery_fee,settings=excluded.settings,
        updated_by=excluded.updated_by,updated_at=now();
  if not p_enabled then
    update public.delivery_profiles set status='disabled', updated_at=now()
     where country_code=p_country_code;
    update public.delivery_zones set active=false
     where tenant_id in (select tenant_id from public.delivery_profiles where country_code=p_country_code)
       and zone_kind='isochrone';
  else
    update public.delivery_profiles set status='queued', updated_at=now()
     where country_code=p_country_code and provider_status='healthy';
    insert into public.delivery_engine_jobs(tenant_id,job_type,payload)
    select tenant_id,'initialize',jsonb_build_object('reason','country_policy_enabled')
      from public.delivery_profiles where country_code=p_country_code
    on conflict do nothing;
  end if;
  perform public.platform_log('delivery.country_policy.updated',
    jsonb_build_object('country_code',p_country_code,'enabled',p_enabled));
end;
$$;
revoke all on function public.admin_update_delivery_country_policy(text,boolean,numeric,numeric,jsonb) from public, anon;
grant execute on function public.admin_update_delivery_country_policy(text,boolean,numeric,numeric,jsonb) to authenticated;

create or replace function public.admin_update_delivery_provider(
  p_provider_key text,
  p_enabled boolean,
  p_public_config jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_role(auth.uid(), 'admin') or coalesce(auth.jwt()->>'aal','') <> 'aal2' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_provider_key <> 'open_source_estimate' then
    raise exception 'invalid_delivery_provider' using errcode = '22023';
  end if;
  insert into public.delivery_provider_settings(provider_key,enabled,status,public_config,updated_by,updated_at)
  values (p_provider_key,p_enabled,case when p_enabled then 'not_configured' else 'disabled' end,coalesce(p_public_config,'{}'::jsonb),auth.uid(),now())
  on conflict (provider_key) do update
    set enabled=excluded.enabled,
        status=case when excluded.enabled then 'not_configured' else 'disabled' end,
        public_config=excluded.public_config,updated_by=excluded.updated_by,updated_at=now();
  if p_provider_key='open_source_estimate' and not p_enabled then
    update public.delivery_profiles set status='disabled',provider_status='disabled',updated_at=now()
     where provider_key='open_source_estimate';
    update public.delivery_zones set active=false
     where zone_kind='isochrone' and tenant_id in (select tenant_id from public.delivery_profiles where provider_key='open_source_estimate');
  elsif p_provider_key='open_source_estimate' and p_enabled then
    update public.delivery_profiles set status='queued',provider_status='not_configured',updated_at=now()
     where provider_key='open_source_estimate';
    insert into public.delivery_engine_jobs(tenant_id,job_type,payload)
    select tenant_id,'initialize',jsonb_build_object('reason','routing_provider_enabled')
      from public.delivery_profiles where provider_key='open_source_estimate'
    on conflict do nothing;
  end if;
  perform public.platform_log('delivery.provider.updated',
    jsonb_build_object('provider_key',p_provider_key,'enabled',p_enabled));
end;
$$;
revoke all on function public.admin_update_delivery_provider(text,boolean,jsonb) from public, anon;
grant execute on function public.admin_update_delivery_provider(text,boolean,jsonb) to authenticated;

create or replace function public.admin_upsert_delivery_economic_observation(
  p_country_code text,
  p_metric text,
  p_value numeric,
  p_unit text,
  p_currency text,
  p_source_name text,
  p_source_url text,
  p_observed_at timestamptz,
  p_freshness_seconds integer default 86400,
  p_confidence numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.has_role(auth.uid(), 'admin') or coalesce(auth.jwt()->>'aal','') <> 'aal2' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_country_code !~ '^[A-Z]{2}$'
     or p_metric not in ('fuel_price_per_liter','inflation_rate')
     or p_value < 0 or p_freshness_seconds < 3600
     or nullif(trim(p_source_name),'') is null
     or nullif(trim(coalesce(p_source_url,'')),'') is null or p_source_url !~ '^https://'
     or p_observed_at is null or p_observed_at > now() + interval '1 day'
     or (p_metric='fuel_price_per_liter' and (p_unit <> 'currency/liter' or nullif(trim(coalesce(p_currency,'')),'') is null))
     or (p_confidence is not null and p_confidence not between 0 and 1) then
    raise exception 'invalid_economic_observation' using errcode = '22023';
  end if;
  insert into public.delivery_economic_observations(
    country_code,metric,value,unit,currency,source_name,source_url,observed_at,
    fetched_at,freshness_seconds,confidence
  ) values (
    p_country_code,p_metric,p_value,p_unit,p_currency,p_source_name,p_source_url,p_observed_at,
    now(),p_freshness_seconds,p_confidence
  ) returning id into v_id;
  update public.delivery_profiles
     set status='queued',last_error_code=null,last_error_at=null,updated_at=now()
   where country_code=p_country_code
     and pricing_config->>'use_fuel_observation'='true'
     and status <> 'disabled';
  insert into public.delivery_engine_jobs(tenant_id,job_type,payload)
  select tenant_id,'refresh_pricing',jsonb_build_object('reason','economic_observation_updated')
    from public.delivery_profiles
   where country_code=p_country_code
     and pricing_config->>'use_fuel_observation'='true'
     and provider_status='healthy'
     and status='queued'
  on conflict do nothing;
  perform public.platform_log('delivery.economic_observation.created',
    jsonb_build_object('country_code',p_country_code,'metric',p_metric,'source_name',p_source_name));
  return v_id;
end;
$$;
revoke all on function public.admin_upsert_delivery_economic_observation(text,text,numeric,text,text,text,text,timestamptz,integer,numeric) from public, anon;
grant execute on function public.admin_upsert_delivery_economic_observation(text,text,numeric,text,text,text,text,timestamptz,integer,numeric) to authenticated;

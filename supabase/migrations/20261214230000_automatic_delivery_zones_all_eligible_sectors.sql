-- Automatic ElooGo delivery-zone generation for every eligible tenant.
-- Geodesic polygons are explicitly labelled as estimates; Waze remains the
-- driver navigation layer and does not provide route-distance data to ElooGo.

create or replace function public.delivery_geodesic_circle_geojson(
  p_center_lat double precision,
  p_center_lng double precision,
  p_radius_m integer
) returns jsonb
language sql
immutable
set search_path = pg_catalog
as $$
  select jsonb_build_object(
    'type','Polygon',
    'coordinates',jsonb_build_array(
      jsonb_agg(
        jsonb_build_array(
          round((
            p_center_lng
            + (p_radius_m::double precision
              / (111320.0 * greatest(cos(radians(p_center_lat)),0.01)))
              * sin(2 * pi() * i / 72.0)
          )::numeric,8),
          round((
            p_center_lat
            + (p_radius_m::double precision / 111320.0)
              * cos(2 * pi() * i / 72.0)
          )::numeric,8)
        ) order by i
      )
    )
  )
  from generate_series(0,72) as g(i);
$$;

create or replace function public.generate_smart_delivery_zones_for_profile(p_tenant_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_profile public.delivery_profiles%rowtype;
  v_minutes integer;
  v_radius_m integer;
  v_code text;
  v_name text;
  v_geometry jsonb;
  v_fee bigint;
  v_currency text;
  v_total integer := 0;
  v_changed integer;
begin
  select * into v_profile
    from public.delivery_profiles
   where tenant_id = p_tenant_id
   for update;

  if not found
     or v_profile.status <> 'ready'
     or v_profile.origin_lat is null
     or v_profile.origin_lng is null
     or v_profile.origin_lat not between -90 and 90
     or v_profile.origin_lng not between -180 and 180 then
    return 0;
  end if;

  v_currency := upper(trim(coalesce(v_profile.currency,'XOF')));
  if v_currency not in ('XOF','XAF') then
    return 0;
  end if;

  -- Same five delivery bands used by the existing ElooGo isochrone UI.
  -- The estimated radii use the configured open-source geodesic speed model.
  for v_minutes, v_radius_m in
    select * from (values
      (5,1543),
      (10,3086),
      (15,4630),
      (20,6173),
      (30,9259)
    ) as bands(minutes,radius_m)
  loop
    v_code := 'isochrone_' || v_minutes || 'm';
    v_name := 'Zone estimée ' || v_minutes || ' min';
    v_geometry := public.delivery_geodesic_circle_geojson(
      v_profile.origin_lat,v_profile.origin_lng,v_radius_m
    );
    v_fee := public.delivery_fee_for_distance(v_radius_m,v_currency);

    update public.delivery_zones
       set name = v_name,
           fee = v_fee,
           min_order = 0,
           active = true,
           geometry_geojson = v_geometry,
           center_lat = v_profile.origin_lat,
           center_lng = v_profile.origin_lng,
           route_distance_m = null,
           route_duration_s = v_minutes * 60,
           confidence = 0.55,
           pricing_breakdown = jsonb_build_object(
             'pricing_mode','distance_step',
             'pricing_version',3,
             'distance_basis','geodesic_estimate',
             'estimated_distance_m',v_radius_m,
             'step_distance_m',2000,
             'step_fee',500,
             'currency',v_currency,
             'calculated_fee',v_fee
           ),
           source_metadata = coalesce(source_metadata,'{}'::jsonb)
             || jsonb_build_object(
               'provider','open_source_estimate',
               'method','geodesic_speed_estimate',
               'profile',v_profile.default_vehicle,
               'generated_by','eloogo_database_zone_sync',
               'generated_at',now(),
               'time_limit_seconds',v_minutes * 60
             ),
           zone_kind = 'isochrone'
     where tenant_id = p_tenant_id
       and zone_code = v_code
       and zone_kind = 'isochrone';
    get diagnostics v_changed = row_count;

    if v_changed = 0 then
      insert into public.delivery_zones(
        tenant_id,name,fee,min_order,active,zone_code,geometry_geojson,
        center_lat,center_lng,route_distance_m,route_duration_s,
        confidence,pricing_breakdown,source_metadata,zone_kind
      )
      select
        p_tenant_id,v_name,v_fee,0,true,v_code,v_geometry,
        v_profile.origin_lat,v_profile.origin_lng,null,v_minutes * 60,
        0.55,
        jsonb_build_object(
          'pricing_mode','distance_step',
          'pricing_version',3,
          'distance_basis','geodesic_estimate',
          'estimated_distance_m',v_radius_m,
          'step_distance_m',2000,
          'step_fee',500,
          'currency',v_currency,
          'calculated_fee',v_fee
        ),
        jsonb_build_object(
          'provider','open_source_estimate',
          'method','geodesic_speed_estimate',
          'profile',v_profile.default_vehicle,
          'generated_by','eloogo_database_zone_sync',
          'generated_at',now(),
          'time_limit_seconds',v_minutes * 60
        ),
        'isochrone'
      where not exists (
        select 1 from public.delivery_zones z
         where z.tenant_id=p_tenant_id
           and z.zone_code=v_code
           and z.zone_kind='isochrone'
      );
      get diagnostics v_changed = row_count;
    end if;

    v_total := v_total + v_changed;
  end loop;

  update public.delivery_profiles
     set last_zone_refresh_at=now(),
         next_refresh_at=now() + interval '7 days',
         updated_at=now()
   where tenant_id=p_tenant_id;

  return v_total;
end;
$$;

create or replace function public.auto_generate_smart_delivery_zones()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if new.status='ready'
     and new.origin_lat is not null
     and new.origin_lng is not null
     and (
       tg_op='INSERT'
       or old.status is distinct from new.status
       or old.origin_lat is distinct from new.origin_lat
       or old.origin_lng is distinct from new.origin_lng
       or old.currency is distinct from new.currency
       or old.default_vehicle is distinct from new.default_vehicle
     ) then
    perform public.generate_smart_delivery_zones_for_profile(new.tenant_id);
  end if;
  return new;
end;
$$;

drop trigger if exists delivery_profile_auto_zone_sync on public.delivery_profiles;
create trigger delivery_profile_auto_zone_sync
after insert or update of status,origin_lat,origin_lng,currency,default_vehicle
on public.delivery_profiles
for each row
execute function public.auto_generate_smart_delivery_zones();

-- Repair two existing eligible profiles that already have verified coordinates.
-- Keep all other profiles blocked until their business address or pricing data
-- is actually supplied; never invent a merchant's location.
update public.tenants
   set currency=upper(trim(currency))
 where name in ('EldLine','Lise store')
   and currency is not null
   and currency <> upper(trim(currency));

update public.delivery_profiles p
   set pricing_config = case
         when t.name='EldLine' then
           '{
             "base_fee":250,
             "maximum_fee":5000,
             "minimum_fee":500,
             "pricing_mode":"automatic_platform_default",
             "margin_percent":15,
             "cost_per_minute":10,
             "pricing_version":1,
             "access_surcharge":0,
             "use_fuel_observation":true,
             "free_delivery_min_order":0,
             "maintenance_cost_per_km":25,
             "fuel_consumption_l_per_100km":7.5
           }'::jsonb
         else p.pricing_config
       end,
       currency=upper(trim(coalesce(t.currency,p.currency))),
       provider_key='open_source_estimate',
       provider_status='healthy',
       status='ready',
       last_error_code=null,
       last_error_at=null,
       updated_at=now()
  from public.tenants t
 where t.id=p.tenant_id
   and t.name in ('EldLine','Lise store')
   and p.origin_lat is not null
   and p.origin_lng is not null;

-- Backfill every currently ready eligible tenant and complete only jobs
-- whose profiles now have all five generated zones.
do $$
declare r record;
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
    perform public.generate_smart_delivery_zones_for_profile(r.tenant_id);
  end loop;
end;
$$;

update public.delivery_engine_jobs j
   set status='completed',
       locked_at=null,
       lock_token=null,
       last_error_code=null,
       updated_at=now()
 where j.status='pending'
   and j.job_type='initialize'
   and exists (
     select 1
       from public.delivery_profiles p
      where p.tenant_id=j.tenant_id
        and p.status='ready'
        and (select count(*) from public.delivery_zones z
              where z.tenant_id=j.tenant_id
                and z.zone_kind='isochrone'
                and z.active=true) >= 5
   );
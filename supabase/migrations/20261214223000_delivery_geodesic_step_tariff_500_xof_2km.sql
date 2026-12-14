create or replace function public.enforce_delivery_zone_geodesic_tariff()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
declare
  v_point jsonb;
  v_lng double precision;
  v_lat double precision;
  v_radius_m integer;
  v_currency text;
  v_fee bigint;
  v_a double precision;
begin
  -- Prefer a real routed distance whenever one is available.
  if new.route_distance_m is not null
     or new.zone_kind <> 'isochrone'
     or new.geometry_geojson is null
     or new.center_lat is null
     or new.center_lng is null then
    return new;
  end if;

  v_point := new.geometry_geojson->'coordinates'->0->0;
  if jsonb_typeof(v_point) <> 'array' or jsonb_array_length(v_point) < 2 then
    return new;
  end if;

  v_lng := (v_point->>0)::double precision;
  v_lat := (v_point->>1)::double precision;

  -- The existing open-source zone generator creates geodesic isochrone
  -- polygons. Use the polygon's first perimeter point as its estimated
  -- radius, and label it explicitly as an estimate (not a road route).
  v_a := power(sin(radians((v_lat - new.center_lat) / 2)), 2)
       + cos(radians(new.center_lat)) * cos(radians(v_lat))
       * power(sin(radians((v_lng - new.center_lng) / 2)), 2);
  v_radius_m := greatest(0, round(6371000 * 2 * asin(sqrt(least(1, greatest(0, v_a)))))::integer);

  select upper(trim(coalesce(nullif(t.currency,''),'XOF')))
    into v_currency
    from public.tenants t
   where t.id = new.tenant_id;

  v_fee := public.delivery_fee_for_distance(v_radius_m, coalesce(v_currency,'XOF'));
  if v_fee is null then
    return new;
  end if;

  new.fee := v_fee;
  new.pricing_breakdown := coalesce(new.pricing_breakdown,'{}'::jsonb)
    || jsonb_build_object(
      'pricing_mode','distance_step',
      'pricing_version',3,
      'distance_basis','geodesic_estimate',
      'estimated_distance_m',v_radius_m,
      'step_distance_m',2000,
      'step_fee',500,
      'currency',v_currency,
      'calculated_fee',v_fee
    );
  return new;
end;
$$;

drop trigger if exists delivery_zone_geodesic_tariff on public.delivery_zones;
create trigger delivery_zone_geodesic_tariff
before insert or update of geometry_geojson, center_lat, center_lng, tenant_id, zone_kind
on public.delivery_zones
for each row
execute function public.enforce_delivery_zone_geodesic_tariff();

-- Recalculate every existing generated isochrone zone. Manual zones remain
-- merchant-managed because they have no reliable geographic radius.
update public.delivery_zones
   set geometry_geojson = geometry_geojson
 where zone_kind = 'isochrone'
   and geometry_geojson is not null
   and center_lat is not null
   and center_lng is not null
   and route_distance_m is null;
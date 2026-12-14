create or replace function public.delivery_fee_for_distance(p_distance_m integer, p_currency text default 'XOF')
returns bigint
language sql
immutable
strict
set search_path = pg_catalog
as $function$
  select case
    when p_distance_m <= 0 then 0::bigint
    when upper(trim(p_currency)) not in ('XOF','XAF') then null::bigint
    else ceil(p_distance_m::numeric / 2000)::bigint * 500
  end
$function$;

create or replace function public.enforce_delivery_zone_distance_tariff()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $function$
declare
  v_currency text;
  v_fee bigint;
begin
  if new.route_distance_m is null then
    return new;
  end if;

  select upper(trim(coalesce(nullif(t.currency,''),'XOF')))
    into v_currency
    from public.tenants t
   where t.id = new.tenant_id;

  v_fee := public.delivery_fee_for_distance(new.route_distance_m,coalesce(v_currency,'XOF'));
  if v_fee is null then
    raise exception 'delivery_tariff_currency_unsupported' using errcode='22023';
  end if;

  new.fee := v_fee;
  new.pricing_breakdown := coalesce(new.pricing_breakdown,'{}'::jsonb)
    || jsonb_build_object(
      'pricing_mode','distance_step',
      'pricing_version',2,
      'distance_m',new.route_distance_m,
      'step_distance_m',2000,
      'step_fee',500,
      'currency',v_currency,
      'calculated_fee',v_fee
    );
  return new;
end;
$function$;

drop trigger if exists delivery_zone_distance_tariff on public.delivery_zones;
create trigger delivery_zone_distance_tariff
before insert or update of route_distance_m,tenant_id,fee
on public.delivery_zones
for each row execute function public.enforce_delivery_zone_distance_tariff();

update public.delivery_zones z
   set route_distance_m=z.route_distance_m
 where z.route_distance_m is not null;

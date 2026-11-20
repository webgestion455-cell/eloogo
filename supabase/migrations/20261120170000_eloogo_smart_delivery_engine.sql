-- ElooGo Smart Delivery: tenant-scoped configuration, provider provenance, quotes and immutable order snapshots.
-- Existing delivery_zones, drivers and orders are extended in place; no existing rows are removed.

create table if not exists public.delivery_profiles (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued','initializing','ready','degraded','needs_configuration','disabled','failed')),
  management_mode text not null default 'automatic' check (management_mode in ('automatic','semi_automatic','manual')),
  provider_key text,
  provider_status text not null default 'not_configured' check (provider_status in ('not_configured','healthy','degraded','unavailable')),
  origin_lat double precision,
  origin_lng double precision,
  country_code text,
  administrative_area text,
  locality text,
  currency text not null default 'XOF',
  default_vehicle text not null default 'car',
  pricing_config jsonb not null default '{}'::jsonb,
  last_geocoded_at timestamptz,
  last_zone_refresh_at timestamptz,
  last_pricing_refresh_at timestamptz,
  next_refresh_at timestamptz,
  source_metadata jsonb not null default '{}'::jsonb,
  last_error_code text,
  last_error_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint delivery_profiles_origin_lat_range check (origin_lat is null or origin_lat between -90 and 90),
  constraint delivery_profiles_origin_lng_range check (origin_lng is null or origin_lng between -180 and 180),
  constraint delivery_profiles_country_code_check check (country_code is null or country_code ~ '^[A-Z]{2}$')
);

alter table public.delivery_zones
  add column if not exists zone_code text,
  add column if not exists geometry_geojson jsonb,
  add column if not exists center_lat double precision,
  add column if not exists center_lng double precision,
  add column if not exists route_distance_m integer,
  add column if not exists route_duration_s integer,
  add column if not exists confidence numeric(4,3),
  add column if not exists pricing_breakdown jsonb not null default '{}'::jsonb,
  add column if not exists source_metadata jsonb not null default '{}'::jsonb,
  add column if not exists zone_kind text not null default 'manual'
    check (zone_kind in ('manual','isochrone','administrative','imported'));

create index if not exists delivery_zones_tenant_active_idx
  on public.delivery_zones(tenant_id, active);
create index if not exists delivery_zones_tenant_code_idx
  on public.delivery_zones(tenant_id, zone_code) where zone_code is not null;

create table if not exists public.delivery_quotes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  zone_id uuid references public.delivery_zones(id) on delete set null,
  status text not null default 'ready' check (status in ('ready','consumed','expired','rejected')),
  origin_lat double precision not null,
  origin_lng double precision not null,
  destination_lat double precision not null,
  destination_lng double precision not null,
  route_distance_m integer,
  route_duration_s integer,
  vehicle text not null,
  currency text not null,
  base_transport_cost numeric(14,2) not null default 0,
  operating_cost numeric(14,2) not null default 0,
  access_surcharge numeric(14,2) not null default 0,
  commercial_margin numeric(14,2) not null default 0,
  final_fee numeric(14,2) not null check (final_fee >= 0),
  order_subtotal numeric(14,2) not null default 0 check (order_subtotal >= 0),
  breakdown jsonb not null default '{}'::jsonb,
  provider_key text,
  confidence numeric(4,3),
  source_metadata jsonb not null default '{}'::jsonb,
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  consumed_at timestamptz,
  order_id uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint delivery_quotes_origin_lat_range check (origin_lat between -90 and 90),
  constraint delivery_quotes_origin_lng_range check (origin_lng between -180 and 180),
  constraint delivery_quotes_destination_lat_range check (destination_lat between -90 and 90),
  constraint delivery_quotes_destination_lng_range check (destination_lng between -180 and 180),
  constraint delivery_quotes_confidence_range check (confidence is null or confidence between 0 and 1)
);
create index if not exists delivery_quotes_tenant_created_idx
  on public.delivery_quotes(tenant_id, created_at desc);
create index if not exists delivery_quotes_expiry_idx
  on public.delivery_quotes(expires_at) where status = 'ready';

create table if not exists public.delivery_economic_observations (
  id uuid primary key default gen_random_uuid(),
  country_code text not null check (country_code ~ '^[A-Z]{2}$'),
  region_code text,
  metric text not null,
  value numeric(18,6) not null check (value >= 0),
  unit text not null,
  currency text,
  source_name text not null,
  source_url text,
  observed_at timestamptz not null,
  fetched_at timestamptz not null default now(),
  freshness_seconds integer not null default 86400 check (freshness_seconds > 0),
  confidence numeric(4,3),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint delivery_economic_confidence_range check (confidence is null or confidence between 0 and 1)
);
create index if not exists delivery_economic_country_metric_idx
  on public.delivery_economic_observations(country_code, region_code, metric, observed_at desc);

create table if not exists public.delivery_engine_jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  job_type text not null check (job_type in ('initialize','refresh_zones','refresh_pricing','health_check')),
  status text not null default 'pending' check (status in ('pending','processing','completed','retry','failed')),
  attempts integer not null default 0 check (attempts >= 0),
  run_after timestamptz not null default now(),
  locked_at timestamptz,
  lock_token uuid,
  payload jsonb not null default '{}'::jsonb,
  last_error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists delivery_engine_jobs_due_idx
  on public.delivery_engine_jobs(status, run_after, created_at)
  where status in ('pending','retry');
create unique index if not exists delivery_engine_jobs_one_open_job
  on public.delivery_engine_jobs(tenant_id, job_type)
  where status in ('pending','processing','retry');

create table if not exists public.delivery_audit_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  actor_id uuid,
  event_type text not null,
  before_state jsonb,
  after_state jsonb,
  source text not null default 'system',
  created_at timestamptz not null default now()
);
create index if not exists delivery_audit_events_tenant_created_idx
  on public.delivery_audit_events(tenant_id, created_at desc);

alter table public.orders
  add column if not exists delivery_quote_id uuid references public.delivery_quotes(id) on delete set null,
  add column if not exists delivery_snapshot jsonb;

alter table public.delivery_profiles enable row level security;
alter table public.delivery_quotes enable row level security;
alter table public.delivery_economic_observations enable row level security;
alter table public.delivery_engine_jobs enable row level security;
alter table public.delivery_audit_events enable row level security;

drop policy if exists "delivery profile tenant read" on public.delivery_profiles;
create policy "delivery profile tenant read" on public.delivery_profiles
  for select to authenticated using (public.is_tenant_member(tenant_id));
drop policy if exists "delivery profile tenant update" on public.delivery_profiles;
create policy "delivery profile tenant update" on public.delivery_profiles
  for update to authenticated
  using (public.has_tenant_permission(tenant_id, 'delivery.manage'))
  with check (public.has_tenant_permission(tenant_id, 'delivery.manage'));

drop policy if exists "delivery audit tenant read" on public.delivery_audit_events;
create policy "delivery audit tenant read" on public.delivery_audit_events
  for select to authenticated using (public.has_tenant_permission(tenant_id, 'delivery.manage'));

drop policy if exists "delivery quote tenant read" on public.delivery_quotes;
create policy "delivery quote tenant read" on public.delivery_quotes
  for select to authenticated using (public.has_tenant_permission(tenant_id, 'delivery.manage'));

revoke all on public.delivery_profiles, public.delivery_quotes, public.delivery_economic_observations,
  public.delivery_engine_jobs, public.delivery_audit_events from anon, authenticated;
grant select on public.delivery_profiles to authenticated;
revoke update on public.delivery_profiles from authenticated;
grant select on public.delivery_quotes, public.delivery_audit_events to authenticated;
grant all on public.delivery_profiles, public.delivery_quotes, public.delivery_economic_observations,
  public.delivery_engine_jobs, public.delivery_audit_events to service_role;

insert into public.role_permissions(sector, role, permission)
values ('commerce','manager','delivery.manage'),('commerce','driver','delivery.drive')
on conflict (sector, role, permission) do nothing;

create or replace function public.enqueue_smart_delivery_for_tenant()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.sector in ('restaurant','commerce') then
    if new.sector='commerce' and not ('delivery'=any(coalesce(new.enabled_modules, array[]::text[]))) then
      update public.tenants
         set enabled_modules=array_append(coalesce(enabled_modules,array[]::text[]),'delivery')
       where id=new.id;
    end if;
    insert into public.delivery_profiles(tenant_id, status, currency, locality, source_metadata)
    values (new.id, 'queued', coalesce(nullif(new.currency,''),'XOF'), new.city,
      jsonb_build_object('address_present', nullif(trim(coalesce(new.address,'')), '') is not null,
                         'country_present', nullif(trim(coalesce(new.country,'')), '') is not null))
    on conflict (tenant_id) do nothing;

    update public.delivery_profiles
       set status=case when status='disabled' then status else 'queued' end,
           currency=coalesce(nullif(new.currency,''),currency),
           locality=coalesce(new.city,locality),
           updated_at=now()
     where tenant_id=new.id;

    insert into public.delivery_engine_jobs(tenant_id, job_type, payload)
    values (new.id, 'initialize', jsonb_build_object('reason','tenant_created'))
    on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.enqueue_smart_delivery_for_tenant() from public, anon, authenticated;
drop trigger if exists enqueue_smart_delivery_after_tenant_insert on public.tenants;
create trigger enqueue_smart_delivery_after_tenant_insert
after insert on public.tenants
for each row execute function public.enqueue_smart_delivery_for_tenant();

create or replace function public.prevent_delivery_snapshot_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.delivery_snapshot is not null and (
    new.delivery_snapshot is distinct from old.delivery_snapshot
    or new.delivery_fee is distinct from old.delivery_fee
    or new.delivery_quote_id is distinct from old.delivery_quote_id
  ) then
    raise exception 'delivery_snapshot_immutable' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.prevent_delivery_snapshot_mutation() from public, anon, authenticated;
drop trigger if exists prevent_delivery_snapshot_mutation on public.orders;
create trigger prevent_delivery_snapshot_mutation
before update on public.orders
for each row execute function public.prevent_delivery_snapshot_mutation();

-- Quote-backed checkout: the browser supplies only a quote id; the amount is loaded and
-- validated from the server-owned quote row, then frozen on the order in one transaction.
create or replace function public.place_order_with_delivery_quote(
  p_slug text,
  p_type text,
  p_name text,
  p_phone text,
  p_email text,
  p_address text,
  p_lat double precision,
  p_lng double precision,
  p_table text,
  p_notes text,
  p_items jsonb,
  p_promo text,
  p_payment_method text,
  p_source text,
  p_quote_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant_id uuid;
  v_quote public.delivery_quotes%rowtype;
  v_order jsonb;
  v_order_id uuid;
  v_old_total numeric;
  v_order_subtotal numeric;
  v_new_total numeric;
  v_loyalty_rate numeric := 0.01;
  v_old_points integer;
  v_new_points integer;
begin
  if p_type <> 'delivery' then
    raise exception 'delivery_quote_required_for_delivery';
  end if;
  if (p_lat is null) <> (p_lng is null)
     or (p_lat is not null and p_lat not between -90 and 90)
     or (p_lng is not null and p_lng not between -180 and 180) then
    raise exception 'delivery_destination_coordinates_invalid';
  end if;

  select id into v_tenant_id from public.tenants
   where slug = lower(p_slug) and status = 'active';
  if v_tenant_id is null then raise exception 'not_found'; end if;

  select * into v_quote from public.delivery_quotes
   where id = p_quote_id and tenant_id = v_tenant_id
   for update;
  if not found or v_quote.status <> 'ready' or v_quote.consumed_at is not null or v_quote.expires_at <= now() then
    raise exception 'delivery_quote_expired_or_invalid';
  end if;

  if p_lat is not null and 2 * 6371000 * asin(sqrt(
    power(sin(radians((p_lat - v_quote.destination_lat) / 2)), 2)
    + cos(radians(v_quote.destination_lat)) * cos(radians(p_lat))
    * power(sin(radians((p_lng - v_quote.destination_lng) / 2)), 2)
  )) > 120 then
    raise exception 'delivery_quote_destination_mismatch';
  end if;

  if v_quote.zone_id is null or not exists (
    select 1 from public.delivery_zones z
    where z.id = v_quote.zone_id and z.tenant_id = v_tenant_id and z.active = true
  ) then
    raise exception 'delivery_zone_unavailable';
  end if;

  v_order := public.place_order(
    p_slug, p_type, p_name, p_phone, coalesce(p_email,''), coalesce(p_address,''),
    v_quote.destination_lat, v_quote.destination_lng, v_quote.zone_id, coalesce(p_table,''), coalesce(p_notes,''),
    coalesce(p_items,'[]'::jsonb), coalesce(p_promo,''), coalesce(p_payment_method,'cash'),
    coalesce(p_source,'online')
  );
  v_order_id := (v_order->>'order_id')::uuid;

  select total, subtotal into v_old_total, v_order_subtotal
    from public.orders where id = v_order_id and tenant_id = v_tenant_id;
  if abs(v_order_subtotal - v_quote.order_subtotal) > 0.01 then
    raise exception 'delivery_quote_subtotal_mismatch';
  end if;
  v_new_total := greatest(0, v_old_total - coalesce((select delivery_fee from public.orders where id=v_order_id),0) + v_quote.final_fee);
  begin
    select coalesce(nullif(settings->>'loyalty_rate','')::numeric,0.01)
      into v_loyalty_rate from public.tenants where id=v_tenant_id;
  exception when others then
    v_loyalty_rate := 0.01;
  end;
  v_old_points := floor(coalesce(v_old_total,0) * v_loyalty_rate);
  v_new_points := floor(coalesce(v_new_total,0) * v_loyalty_rate);

  update public.orders
     set delivery_fee = v_quote.final_fee,
         total = v_new_total,
         delivery_quote_id = v_quote.id,
         delivery_snapshot = jsonb_build_object(
           'quote_id', v_quote.id,
           'currency', v_quote.currency,
           'fee', v_quote.final_fee,
           'vehicle', v_quote.vehicle,
           'distance_m', v_quote.route_distance_m,
           'duration_s', v_quote.route_duration_s,
           'breakdown', v_quote.breakdown,
           'provider', v_quote.provider_key,
           'confidence', v_quote.confidence,
           'sources', v_quote.source_metadata,
           'accepted_at', now()
         ),
         updated_at = now()
   where id = v_order_id and tenant_id = v_tenant_id;

  update public.customers
     set total_spent = greatest(0, total_spent + (v_new_total - v_old_total)),
         points = greatest(0, points + (v_new_points - v_old_points))
   where id = (select customer_id from public.orders where id=v_order_id)
     and tenant_id = v_tenant_id;

  update public.delivery_quotes
     set status='consumed', consumed_at=now(), order_id=v_order_id
   where id=v_quote.id;

  return v_order || jsonb_build_object('total', v_new_total, 'delivery_fee', v_quote.final_fee);
end;
$$;
revoke all on function public.place_order_with_delivery_quote(text,text,text,text,text,text,double precision,double precision,text,text,jsonb,text,text,text,uuid) from public;
grant execute on function public.place_order_with_delivery_quote(text,text,text,text,text,text,double precision,double precision,text,text,jsonb,text,text,text,uuid) to anon, authenticated;

create unique index if not exists delivery_zones_tenant_zone_code_uidx
  on public.delivery_zones(tenant_id, zone_code) where zone_code is not null;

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
     where status in ('pending','retry')
       and run_after <= now()
     order by run_after, created_at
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

-- Existing eligible businesses are enrolled without disabling their current legacy zones.
insert into public.delivery_profiles(tenant_id,status,currency,locality,source_metadata)
select t.id,'queued',coalesce(nullif(t.currency,''),'XOF'),t.city,
       jsonb_build_object('enrolled_by_migration',true,'address_present',nullif(trim(coalesce(t.address,'')),'') is not null)
  from public.tenants t
 where t.status='active' and t.sector in ('restaurant','commerce')
on conflict (tenant_id) do nothing;

insert into public.delivery_engine_jobs(tenant_id,job_type,payload)
select p.tenant_id,'initialize',jsonb_build_object('reason','smart_delivery_rollout')
  from public.delivery_profiles p
  join public.tenants t on t.id=p.tenant_id
 where t.status='active' and t.sector in ('restaurant','commerce')
on conflict do nothing;

-- Commerce tenants receive the existing delivery module in navigation; no other sector is changed.
update public.tenants
   set enabled_modules=array_append(coalesce(enabled_modules,array[]::text[]),'delivery')
 where sector='commerce'
   and not ('delivery'=any(coalesce(enabled_modules,array[]::text[])));

-- Atomic Marketplace write primitives for onboarding and inventory reservation.
begin;

create table if not exists public.mp_inventory_reservations (
  id uuid primary key default gen_random_uuid(),
  checkout_key text not null,
  variant_id uuid not null references public.mp_product_variants(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  status text not null default 'reserved' check (status in ('reserved','committed','released','expired')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (checkout_key, variant_id)
);

create index if not exists mp_inventory_reservations_expiry_idx
  on public.mp_inventory_reservations(expires_at) where status = 'reserved';

create or replace function public.mp_create_seller_and_store(
  p_owner_user_id uuid,
  p_seller_kind text,
  p_country_code char(2),
  p_display_name text,
  p_legal_name text,
  p_store_name text,
  p_store_slug text,
  p_description text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_seller public.mp_seller_accounts;
  v_store public.mp_stores;
begin
  if p_owner_user_id is null then raise exception 'marketplace_owner_required'; end if;
  if p_seller_kind not in ('individual','professional','business') then raise exception 'marketplace_seller_kind_invalid'; end if;
  if length(trim(p_display_name)) not between 2 and 120 then raise exception 'marketplace_display_name_invalid'; end if;
  if length(trim(p_store_name)) not between 2 and 120 then raise exception 'marketplace_store_name_invalid'; end if;
  if p_store_slug !~ '^[a-z0-9]+([a-z0-9-]*[a-z0-9])?$' then raise exception 'marketplace_store_slug_invalid'; end if;

  if not exists (
    select 1 from public.mp_countries
    where country_code = p_country_code and seller_onboarding_enabled = true
  ) then raise exception 'marketplace_seller_country_not_open'; end if;

  insert into public.mp_seller_accounts
    (owner_user_id, seller_kind, country_code, display_name, legal_name)
  values
    (p_owner_user_id, p_seller_kind, p_country_code, trim(p_display_name), nullif(trim(p_legal_name), ''))
  returning * into v_seller;

  insert into public.mp_stores
    (seller_account_id, country_code, slug, name, description, status)
  values
    (v_seller.id, p_country_code, lower(p_store_slug), trim(p_store_name), nullif(trim(p_description), ''), 'draft')
  returning * into v_store;

  return jsonb_build_object(
    'seller', jsonb_build_object(
      'id', v_seller.id, 'seller_kind', v_seller.seller_kind,
      'country_code', v_seller.country_code, 'display_name', v_seller.display_name,
      'verification_status', v_seller.verification_status, 'status', v_seller.status
    ),
    'store', jsonb_build_object(
      'id', v_store.id, 'slug', v_store.slug, 'name', v_store.name, 'status', v_store.status
    )
  );
end;
$$;

create or replace function public.mp_reserve_inventory(
  p_checkout_key text,
  p_variant_id uuid,
  p_quantity integer,
  p_ttl_seconds integer default 900
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_existing public.mp_inventory_reservations;
  v_inventory public.mp_inventory;
  v_reservation public.mp_inventory_reservations;
begin
  if p_checkout_key is null or length(p_checkout_key) not between 16 and 160 then
    raise exception 'marketplace_checkout_key_invalid';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000 then
    raise exception 'marketplace_quantity_invalid';
  end if;
  if p_ttl_seconds is null or p_ttl_seconds not between 60 and 1800 then
    raise exception 'marketplace_reservation_ttl_invalid';
  end if;

  -- Serialize retries for the same checkout item, including the first insert race.
  perform pg_advisory_xact_lock(hashtextextended(p_checkout_key || ':' || p_variant_id::text, 0));

  select * into v_existing from public.mp_inventory_reservations
  where checkout_key = p_checkout_key and variant_id = p_variant_id
  for update;

  if found then
    if v_existing.quantity <> p_quantity then raise exception 'marketplace_idempotency_conflict'; end if;
    if v_existing.status = 'reserved' and v_existing.expires_at > now() then
      return jsonb_build_object('reservation_id', v_existing.id, 'status', v_existing.status, 'expires_at', v_existing.expires_at);
    end if;
    if v_existing.status in ('committed','released') then
      raise exception 'marketplace_reservation_already_final';
    end if;
    update public.mp_inventory_reservations
      set status = 'expired', updated_at = now()
      where id = v_existing.id and status = 'reserved';
    update public.mp_inventory
      set quantity_reserved = greatest(0, quantity_reserved - v_existing.quantity), updated_at = now()
      where variant_id = p_variant_id;
  end if;

  select * into v_inventory from public.mp_inventory
  where variant_id = p_variant_id
  for update;

  if not found then raise exception 'marketplace_inventory_missing'; end if;
  if v_inventory.quantity_available - v_inventory.quantity_reserved < p_quantity then
    raise exception 'marketplace_insufficient_stock';
  end if;

  update public.mp_inventory
    set quantity_reserved = quantity_reserved + p_quantity, updated_at = now()
    where variant_id = p_variant_id;

  insert into public.mp_inventory_reservations
    (checkout_key, variant_id, quantity, status, expires_at)
  values
    (p_checkout_key, p_variant_id, p_quantity, 'reserved', now() + make_interval(secs => p_ttl_seconds))
  on conflict (checkout_key, variant_id) do update
    set quantity = excluded.quantity, status = 'reserved',
        expires_at = excluded.expires_at, updated_at = now()
  returning * into v_reservation;

  return jsonb_build_object('reservation_id', v_reservation.id, 'status', v_reservation.status, 'expires_at', v_reservation.expires_at);
end;
$$;

create or replace function public.mp_release_inventory_reservation(p_reservation_id uuid, p_final_status text default 'released')
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_reservation public.mp_inventory_reservations;
begin
  if p_final_status not in ('released','committed','expired') then raise exception 'marketplace_reservation_status_invalid'; end if;
  select * into v_reservation from public.mp_inventory_reservations
    where id = p_reservation_id for update;
  if not found then return false; end if;
  if v_reservation.status <> 'reserved' then return v_reservation.status = p_final_status; end if;

  update public.mp_inventory_reservations
    set status = p_final_status, updated_at = now()
    where id = p_reservation_id;
  update public.mp_inventory
    set quantity_reserved = greatest(0, quantity_reserved - v_reservation.quantity),
        quantity_available = case when p_final_status = 'committed'
          then greatest(0, quantity_available - v_reservation.quantity)
          else quantity_available end,
        updated_at = now()
    where variant_id = v_reservation.variant_id;
  return true;
end;
$$;

alter table public.mp_inventory_reservations enable row level security;
revoke all on public.mp_inventory_reservations from anon, authenticated;
grant all on public.mp_inventory_reservations to service_role;

revoke all on function public.mp_create_seller_and_store(uuid,text,char,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.mp_reserve_inventory(text,uuid,integer,integer) from public, anon, authenticated;
revoke all on function public.mp_release_inventory_reservation(uuid,text) from public, anon, authenticated;
grant execute on function public.mp_create_seller_and_store(uuid,text,char,text,text,text,text,text) to service_role;
grant execute on function public.mp_reserve_inventory(text,uuid,integer,integer) to service_role;
grant execute on function public.mp_release_inventory_reservation(uuid,text) to service_role;

commit;

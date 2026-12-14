begin;

-- Private, append-only audit sink for Secure Core decisions made by trusted server code.
create table if not exists public.secure_core_audit_events (
  id uuid primary key default gen_random_uuid(),
  event_id text not null unique,
  actor_id text not null,
  tenant_id text not null,
  action text not null,
  target_type text not null,
  target_id text not null,
  occurred_at timestamptz not null,
  outcome text not null check (outcome in ('success','denied','failure')),
  policy_code text not null,
  created_at timestamptz not null default now()
);
alter table public.secure_core_audit_events enable row level security;
revoke all on public.secure_core_audit_events from public, anon, authenticated;
grant select, insert on public.secure_core_audit_events to service_role;
create index if not exists secure_core_audit_events_created_at_idx
  on public.secure_core_audit_events (created_at desc);
create index if not exists secure_core_audit_events_actor_created_idx
  on public.secure_core_audit_events (actor_id, created_at desc);

-- The digest guard serializes retries and rejects reuse of a key for a different request body.
create table if not exists public.mp_checkout_idempotency (
  idempotency_key text primary key check (length(idempotency_key) between 16 and 128),
  buyer_user_id uuid,
  guest_access_token_hash text,
  request_digest text not null check (request_digest ~ '^[0-9a-f]{64}$'),
  order_id uuid references public.mp_orders(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((buyer_user_id is not null and guest_access_token_hash is null)
      or (buyer_user_id is null and guest_access_token_hash is not null
          and guest_access_token_hash ~ '^[0-9a-f]{64}$'))
);
alter table public.mp_checkout_idempotency enable row level security;
revoke all on public.mp_checkout_idempotency from public, anon, authenticated;
grant select, insert, update on public.mp_checkout_idempotency to service_role;

create or replace function public.mp_create_checkout_order(
  p_buyer_user_id uuid,
  p_buyer_email text,
  p_cart_id uuid,
  p_currency character,
  p_idempotency_key text,
  p_shipping_address jsonb,
  p_payment_provider text
) returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_store record;
  v_profile record;
  v_distance_km double precision;
  v_fee bigint;
  v_guard public.mp_checkout_idempotency%rowtype;
  v_existing public.mp_orders%rowtype;
  v_result jsonb;
  v_guest_hash text;
  v_digest text;
begin
  if auth.role() <> 'service_role' then raise exception 'marketplace_service_role_required'; end if;
  if p_idempotency_key is null or length(p_idempotency_key) not between 16 and 128
     or p_idempotency_key !~ '^[A-Za-z0-9_.-]+$' then
    raise exception 'marketplace_idempotency_key_invalid';
  end if;
  v_digest := p_shipping_address->>'secureRequestDigest';
  if v_digest is null or v_digest !~ '^[0-9a-f]{64}$' then
    raise exception 'marketplace_idempotency_digest_invalid';
  end if;
  v_guest_hash := case when p_buyer_user_id is null then p_shipping_address->>'guestTokenHash' else null end;
  if p_buyer_user_id is null and coalesce(length(v_guest_hash),0) <> 64 then
    raise exception 'marketplace_guest_access_required';
  end if;

  -- Do not silently replay legacy orders whose original payload digest was never recorded.
  if not exists (select 1 from public.mp_checkout_idempotency where idempotency_key=p_idempotency_key)
     and exists (select 1 from public.mp_orders where idempotency_key=p_idempotency_key) then
    raise exception 'marketplace_idempotency_legacy_unverifiable';
  end if;

  insert into public.mp_checkout_idempotency(
    idempotency_key,buyer_user_id,guest_access_token_hash,request_digest
  ) values (p_idempotency_key,p_buyer_user_id,v_guest_hash,v_digest)
  on conflict (idempotency_key) do nothing;

  select * into v_guard from public.mp_checkout_idempotency
  where idempotency_key=p_idempotency_key for update;
  if not found then raise exception 'marketplace_idempotency_unavailable'; end if;
  if v_guard.buyer_user_id is distinct from p_buyer_user_id
     or v_guard.guest_access_token_hash is distinct from v_guest_hash then
    raise exception 'marketplace_idempotency_conflict';
  end if;
  if v_guard.request_digest is distinct from v_digest then
    raise exception 'marketplace_idempotency_conflict';
  end if;
  if v_guard.order_id is not null then
    select * into v_existing from public.mp_orders where id=v_guard.order_id;
    if not found then raise exception 'marketplace_idempotency_order_missing'; end if;
    return jsonb_build_object(
      'order_id',v_existing.id,'order_number',v_existing.order_number,
      'status',v_existing.status,'grand_total_minor',v_existing.grand_total_minor,
      'currency',v_existing.currency,'idempotent_replay',true
    );
  end if;

  if nullif(p_shipping_address->>'latitude','') is null
     or nullif(p_shipping_address->>'longitude','') is null then
    raise exception 'marketplace_shipping_destination_coordinates_required';
  end if;

  for v_store in
    select distinct st.id store_id,sa.tenant_id
    from public.mp_cart_items ci
    join public.mp_product_variants pv on pv.id=ci.variant_id
    join public.mp_products p on p.id=pv.product_id
    join public.mp_stores st on st.id=p.store_id
    join public.mp_seller_accounts sa on sa.id=st.seller_account_id
    where ci.cart_id=p_cart_id order by st.id
  loop
    perform pg_advisory_xact_lock(hashtextextended(v_store.store_id::text,0));
    select dp.origin_lat,dp.origin_lng into v_profile from public.delivery_profiles dp
    where dp.tenant_id=v_store.tenant_id and dp.origin_lat is not null and dp.origin_lng is not null limit 1;
    if not found then raise exception 'marketplace_shipping_origin_missing'; end if;
    v_distance_km:=nullif(p_shipping_address->'shippingDistancesKm'->>(v_store.store_id::text),'')::double precision;
    if v_distance_km is null or v_distance_km<=0 or v_distance_km>10000 then
      raise exception 'marketplace_shipping_route_unavailable';
    end if;
    if p_currency<>'XOF' then raise exception 'marketplace_shipping_currency_conversion_unavailable'; end if;
    v_fee:=greatest(1,ceil(v_distance_km/2.0)::bigint)*500;
    insert into public.mp_shipping_rates(store_id,destination_country_code,currency,price_minor,delivery_min_days,delivery_max_days,active)
    values(v_store.store_id,(p_shipping_address->>'countryCode')::char(2),p_currency,v_fee,1,7,true)
    on conflict(store_id,destination_country_code,currency) do update
      set price_minor=excluded.price_minor,active=true,updated_at=now();
  end loop;

  v_result := public.mp_create_checkout_order_legacy(
    p_buyer_user_id,p_buyer_email,p_cart_id,p_currency,p_idempotency_key,
    p_shipping_address-'shippingDistancesKm'-'secureRequestDigest',p_payment_provider
  );
  update public.mp_checkout_idempotency
    set order_id=(v_result->>'order_id')::uuid,updated_at=now()
    where idempotency_key=p_idempotency_key;
  return v_result;
end;
$function$;

revoke all on function public.mp_create_checkout_order(uuid,text,uuid,character,text,jsonb,text) from public, anon, authenticated;
grant execute on function public.mp_create_checkout_order(uuid,text,uuid,character,text,jsonb,text) to service_role;

commit;
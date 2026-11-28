-- ElooGo Marketplace transaction and finance foundation.
-- Append-only ledger entries preserve an auditable financial history.
begin;

create table if not exists public.mp_carts (
  id uuid primary key default gen_random_uuid(),
  buyer_user_id uuid references auth.users(id) on delete set null,
  guest_session_hash text unique,
  currency char(3) not null,
  status text not null default 'active' check (status in ('active','converted','abandoned')),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mp_carts_owner_check check (buyer_user_id is not null or guest_session_hash is not null),
  constraint mp_carts_currency_upper check (currency = upper(currency))
);

create table if not exists public.mp_cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.mp_carts(id) on delete cascade,
  variant_id uuid not null references public.mp_product_variants(id) on delete restrict,
  quantity integer not null check (quantity between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cart_id, variant_id)
);

create table if not exists public.mp_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  buyer_user_id uuid references auth.users(id) on delete set null,
  buyer_email text,
  guest_access_token_hash text,
  currency char(3) not null,
  subtotal_minor bigint not null check (subtotal_minor >= 0),
  shipping_total_minor bigint not null default 0 check (shipping_total_minor >= 0),
  tax_total_minor bigint not null default 0 check (tax_total_minor >= 0),
  discount_total_minor bigint not null default 0 check (discount_total_minor >= 0),
  grand_total_minor bigint not null check (grand_total_minor >= 0),
  status text not null default 'pending_payment'
    check (status in ('pending_payment','paid','partially_fulfilled','fulfilled','cancelled','partially_refunded','refunded','disputed')),
  idempotency_key text not null unique,
  placed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mp_orders_buyer_access_check check (
    buyer_user_id is not null or (buyer_email is not null and guest_access_token_hash is not null)
  ),
  constraint mp_orders_currency_upper check (currency = upper(currency)),
  constraint mp_orders_total_check check (
    grand_total_minor = subtotal_minor + shipping_total_minor + tax_total_minor - discount_total_minor
  )
);

create table if not exists public.mp_seller_orders (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.mp_orders(id) on delete restrict,
  seller_account_id uuid not null references public.mp_seller_accounts(id) on delete restrict,
  store_id uuid not null references public.mp_stores(id) on delete restrict,
  currency char(3) not null,
  subtotal_minor bigint not null check (subtotal_minor >= 0),
  shipping_minor bigint not null default 0 check (shipping_minor >= 0),
  commission_minor bigint not null default 0 check (commission_minor >= 0),
  seller_net_minor bigint not null default 0 check (seller_net_minor >= 0),
  status text not null default 'pending_payment'
    check (status in ('pending_payment','paid','confirmed','preparing','shipped','in_transit','delivered','cancelled','return_requested','partially_refunded','refunded','disputed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mp_seller_orders_currency_upper check (currency = upper(currency)),
  unique (order_id, store_id)
);

create table if not exists public.mp_order_items (
  id uuid primary key default gen_random_uuid(),
  seller_order_id uuid not null references public.mp_seller_orders(id) on delete restrict,
  product_id uuid references public.mp_products(id) on delete set null,
  variant_id uuid references public.mp_product_variants(id) on delete set null,
  product_title_snapshot text not null,
  sku_snapshot text not null,
  quantity integer not null check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  line_total_minor bigint not null check (line_total_minor = unit_price_minor * quantity),
  currency char(3) not null,
  category_id_snapshot uuid,
  commission_rate_bps integer not null check (commission_rate_bps between 0 and 10000),
  commission_minor bigint not null check (commission_minor >= 0),
  seller_net_minor bigint not null check (seller_net_minor >= 0),
  created_at timestamptz not null default now(),
  constraint mp_order_items_currency_upper check (currency = upper(currency)),
  constraint mp_order_items_split_check check (commission_minor + seller_net_minor = line_total_minor)
);

create table if not exists public.mp_payment_attempts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.mp_orders(id) on delete restrict,
  provider text not null,
  provider_reference text,
  idempotency_key text not null unique,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null,
  status text not null default 'created'
    check (status in ('created','pending','succeeded','failed','cancelled','refunded','partially_refunded')),
  verified_at timestamptz,
  provider_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mp_payment_attempts_currency_upper check (currency = upper(currency)),
  unique (provider, provider_reference)
);

create table if not exists public.mp_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.mp_orders(id) on delete restrict,
  seller_order_id uuid references public.mp_seller_orders(id) on delete restrict,
  account_kind text not null check (account_kind in ('buyer_payment','platform_commission','seller_payable','payment_fee','refund_payable','payout_clearing')),
  direction text not null check (direction in ('credit','debit')),
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null,
  source_type text not null,
  source_id text not null,
  idempotency_key text not null unique,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  constraint mp_ledger_currency_upper check (currency = upper(currency))
);

create table if not exists public.mp_shipments (
  id uuid primary key default gen_random_uuid(),
  seller_order_id uuid not null references public.mp_seller_orders(id) on delete restrict,
  management_mode text not null check (management_mode in ('seller','partner_carrier')),
  carrier_code text,
  tracking_number text,
  tracking_url text,
  status text not null default 'pending'
    check (status in ('pending','label_created','ready_for_pickup','picked_up','in_transit','out_for_delivery','delivered','failed','lost','returned')),
  shipped_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (carrier_code, tracking_number)
);

create table if not exists public.mp_shipment_events (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.mp_shipments(id) on delete restrict,
  event_code text not null,
  event_label text not null,
  event_at timestamptz not null,
  location text,
  source text not null check (source in ('seller','carrier','admin','system')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.mp_refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.mp_orders(id) on delete restrict,
  seller_order_id uuid references public.mp_seller_orders(id) on delete restrict,
  payment_attempt_id uuid not null references public.mp_payment_attempts(id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null,
  reason_code text not null,
  status text not null default 'requested'
    check (status in ('requested','approved','processing','succeeded','failed','rejected')),
  provider_reference text,
  idempotency_key text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mp_refunds_currency_upper check (currency = upper(currency))
);

create index if not exists mp_cart_items_cart_idx on public.mp_cart_items(cart_id);
create index if not exists mp_orders_buyer_date_idx on public.mp_orders(buyer_user_id, placed_at desc);
create index if not exists mp_seller_orders_seller_date_idx on public.mp_seller_orders(seller_account_id, created_at desc);
create index if not exists mp_order_items_seller_order_idx on public.mp_order_items(seller_order_id);
create index if not exists mp_payment_attempts_order_idx on public.mp_payment_attempts(order_id, created_at desc);
create index if not exists mp_ledger_order_idx on public.mp_ledger_entries(order_id, created_at);
create index if not exists mp_ledger_seller_order_idx on public.mp_ledger_entries(seller_order_id, created_at);
create index if not exists mp_shipments_seller_order_idx on public.mp_shipments(seller_order_id);
create index if not exists mp_shipment_events_timeline_idx on public.mp_shipment_events(shipment_id, event_at desc);
create index if not exists mp_refunds_order_idx on public.mp_refunds(order_id, created_at desc);

create or replace function public.mp_reject_ledger_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  raise exception 'marketplace_ledger_is_append_only';
end;
$$;

drop trigger if exists mp_ledger_entries_no_update on public.mp_ledger_entries;
create trigger mp_ledger_entries_no_update
before update or delete on public.mp_ledger_entries
for each row execute function public.mp_reject_ledger_mutation();

alter table public.mp_carts enable row level security;
alter table public.mp_cart_items enable row level security;
alter table public.mp_orders enable row level security;
alter table public.mp_seller_orders enable row level security;
alter table public.mp_order_items enable row level security;
alter table public.mp_payment_attempts enable row level security;
alter table public.mp_ledger_entries enable row level security;
alter table public.mp_shipments enable row level security;
alter table public.mp_shipment_events enable row level security;
alter table public.mp_refunds enable row level security;

revoke all on public.mp_carts, public.mp_cart_items, public.mp_orders,
  public.mp_seller_orders, public.mp_order_items, public.mp_payment_attempts,
  public.mp_ledger_entries, public.mp_shipments, public.mp_shipment_events,
  public.mp_refunds from anon, authenticated;

grant all on public.mp_carts, public.mp_cart_items, public.mp_orders,
  public.mp_seller_orders, public.mp_order_items, public.mp_payment_attempts,
  public.mp_ledger_entries, public.mp_shipments, public.mp_shipment_events,
  public.mp_refunds to service_role;

revoke all on function public.mp_reject_ledger_mutation() from public, anon, authenticated;

commit;

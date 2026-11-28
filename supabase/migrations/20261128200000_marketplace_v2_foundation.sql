-- ElooGo Marketplace foundation v2.
-- New isolated tables; the preserved customer profiles and ElooGo sector data are untouched.
-- All Marketplace data access is server-mediated through the Worker/service role.
begin;

create table if not exists public.mp_countries (
  country_code char(2) primary key,
  name_en text not null,
  name_fr text not null,
  default_currency char(3) not null,
  enabled boolean not null default false,
  payments_ready boolean not null default false,
  seller_payouts_ready boolean not null default false,
  shipping_ready boolean not null default false,
  compliance_reviewed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mp_countries_code_upper check (country_code = upper(country_code)),
  constraint mp_countries_currency_upper check (default_currency = upper(default_currency))
);

create table if not exists public.mp_seller_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  seller_kind text not null check (seller_kind in ('individual','professional','business')),
  country_code char(2) not null references public.mp_countries(country_code),
  display_name text not null check (char_length(trim(display_name)) between 2 and 120),
  legal_name text,
  verification_status text not null default 'pending'
    check (verification_status in ('pending','in_review','verified','rejected','suspended')),
  status text not null default 'pending'
    check (status in ('pending','active','suspended','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_user_id)
);

create table if not exists public.mp_stores (
  id uuid primary key default gen_random_uuid(),
  seller_account_id uuid not null references public.mp_seller_accounts(id) on delete restrict,
  country_code char(2) not null references public.mp_countries(country_code),
  slug text not null unique check (slug ~ '^[a-z0-9]+([a-z0-9-]*[a-z0-9])?$'),
  name text not null check (char_length(trim(name)) between 2 and 120),
  description text,
  logo_object_key text,
  banner_object_key text,
  status text not null default 'draft'
    check (status in ('draft','pending_review','published','suspended','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.mp_categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.mp_categories(id) on delete restrict,
  slug text not null unique,
  name_en text not null,
  name_fr text not null,
  commission_rate_bps integer check (commission_rate_bps between 0 and 10000),
  enabled boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.mp_products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.mp_stores(id) on delete restrict,
  category_id uuid not null references public.mp_categories(id) on delete restrict,
  slug text not null,
  title text not null check (char_length(trim(title)) between 2 and 180),
  description text not null default '',
  brand text,
  product_status text not null default 'draft'
    check (product_status in ('draft','pending_review','published','suspended','archived')),
  currency char(3) not null,
  price_minor bigint not null check (price_minor >= 0),
  compare_at_price_minor bigint check (compare_at_price_minor is null or compare_at_price_minor >= price_minor),
  condition text not null default 'new' check (condition in ('new','used','refurbished')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, slug),
  constraint mp_products_currency_upper check (currency = upper(currency))
);

create table if not exists public.mp_product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.mp_products(id) on delete restrict,
  sku text not null,
  title text not null default 'Default',
  attributes jsonb not null default '{}'::jsonb check (jsonb_typeof(attributes) = 'object'),
  price_minor bigint check (price_minor is null or price_minor >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, sku)
);

create table if not exists public.mp_inventory (
  variant_id uuid primary key references public.mp_product_variants(id) on delete restrict,
  quantity_available integer not null default 0 check (quantity_available >= 0),
  quantity_reserved integer not null default 0 check (quantity_reserved >= 0),
  updated_at timestamptz not null default now(),
  constraint mp_inventory_not_over_reserved check (quantity_reserved <= quantity_available)
);

create table if not exists public.mp_product_media (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.mp_products(id) on delete restrict,
  object_key text not null,
  media_type text not null check (media_type in ('image','video')),
  alt_text text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (product_id, object_key)
);

create table if not exists public.mp_commission_rules (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.mp_categories(id) on delete restrict,
  country_code char(2) references public.mp_countries(country_code),
  rate_bps integer not null check (rate_bps between 0 and 10000),
  effective_from timestamptz not null,
  effective_until timestamptz,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  constraint mp_commission_valid_period check (effective_until is null or effective_until > effective_from)
);

create index if not exists mp_seller_accounts_owner_idx on public.mp_seller_accounts(owner_user_id);
create index if not exists mp_stores_seller_idx on public.mp_stores(seller_account_id);
create index if not exists mp_products_store_status_idx on public.mp_products(store_id, product_status);
create index if not exists mp_products_category_status_idx on public.mp_products(category_id, product_status);
create index if not exists mp_variants_product_idx on public.mp_product_variants(product_id);
create index if not exists mp_commission_lookup_idx on public.mp_commission_rules(category_id, country_code, effective_from desc)
  where enabled = true;

alter table public.mp_countries enable row level security;
alter table public.mp_seller_accounts enable row level security;
alter table public.mp_stores enable row level security;
alter table public.mp_categories enable row level security;
alter table public.mp_products enable row level security;
alter table public.mp_product_variants enable row level security;
alter table public.mp_inventory enable row level security;
alter table public.mp_product_media enable row level security;
alter table public.mp_commission_rules enable row level security;

revoke all on public.mp_countries, public.mp_seller_accounts, public.mp_stores,
  public.mp_categories, public.mp_products, public.mp_product_variants,
  public.mp_inventory, public.mp_product_media, public.mp_commission_rules
  from anon, authenticated;

grant all on public.mp_countries, public.mp_seller_accounts, public.mp_stores,
  public.mp_categories, public.mp_products, public.mp_product_variants,
  public.mp_inventory, public.mp_product_media, public.mp_commission_rules
  to service_role;

commit;

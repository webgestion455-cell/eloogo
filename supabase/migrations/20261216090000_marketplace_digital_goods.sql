-- Marketplace digital goods foundation: private assets and paid-order entitlements.
alter table public.mp_products
  add column if not exists product_type text not null default 'physical'
  check (product_type in ('physical','digital'));

create table if not exists public.mp_digital_assets (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.mp_products(id) on delete cascade,
  storage_bucket text not null default 'marketplace-digital-assets',
  storage_path text not null,
  original_filename text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 104857600),
  sha256 text,
  version integer not null default 1 check (version > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(product_id,version),
  unique(storage_bucket,storage_path)
);

create index if not exists mp_digital_assets_product_active_idx
  on public.mp_digital_assets(product_id) where active;

create table if not exists public.mp_digital_entitlements (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.mp_orders(id) on delete cascade,
  order_item_id uuid not null references public.mp_order_items(id) on delete cascade,
  product_id uuid not null references public.mp_products(id) on delete restrict,
  digital_asset_id uuid not null references public.mp_digital_assets(id) on delete restrict,
  buyer_user_id uuid,
  guest_access_token_hash text,
  buyer_email text not null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  download_count integer not null default 0 check(download_count >= 0),
  last_downloaded_at timestamptz,
  unique(order_item_id,digital_asset_id),
  check ((buyer_user_id is not null and guest_access_token_hash is null)
      or (buyer_user_id is null and guest_access_token_hash ~ '^[a-f0-9]{64}$'))
);

create index if not exists mp_digital_entitlements_buyer_idx
  on public.mp_digital_entitlements(buyer_user_id,granted_at desc)
  where revoked_at is null;
create index if not exists mp_digital_entitlements_guest_idx
  on public.mp_digital_entitlements(guest_access_token_hash,granted_at desc)
  where revoked_at is null;

alter table public.mp_digital_assets enable row level security;
alter table public.mp_digital_entitlements enable row level security;
revoke all on public.mp_digital_assets from anon, authenticated;
revoke all on public.mp_digital_entitlements from anon, authenticated;
grant all on public.mp_digital_assets to service_role;
grant all on public.mp_digital_entitlements to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values(
 'marketplace-digital-assets','marketplace-digital-assets',false,104857600,
 array['application/pdf','application/epub+zip','application/zip','application/msword',
 'application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/plain',
 'application/rtf','application/vnd.oasis.opendocument.text']::text[]
)
on conflict(id) do update set
 public=false,
 file_size_limit=104857600,
 allowed_mime_types=excluded.allowed_mime_types;

create or replace function public.mp_grant_digital_entitlements_after_payment()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
 if new.status='paid' and old.status is distinct from 'paid' then
   insert into public.mp_digital_entitlements(
     order_id,order_item_id,product_id,digital_asset_id,buyer_user_id,
     guest_access_token_hash,buyer_email
   )
   select so.order_id,oi.id,p.id,da.id,o.buyer_user_id,o.guest_access_token_hash,o.buyer_email
   from public.mp_seller_orders so
   join public.mp_order_items oi on oi.seller_order_id=so.id
   join public.mp_products p on p.id=oi.product_id
   join lateral (
     select a.id from public.mp_digital_assets a
     where a.product_id=p.id and a.active=true
     order by a.version desc limit 1
   ) da on true
   join public.mp_orders o on o.id=so.order_id
   where so.order_id=new.id and p.product_type='digital'
   on conflict(order_item_id,digital_asset_id) do nothing;
 end if;
 return new;
end;
$$;

drop trigger if exists mp_orders_grant_digital_entitlements on public.mp_orders;
create trigger mp_orders_grant_digital_entitlements
after update of status on public.mp_orders
for each row execute function public.mp_grant_digital_entitlements_after_payment();

comment on table public.mp_digital_assets is
 'Private seller-owned digital product files. Download only through an entitlement-checked server route.';
comment on table public.mp_digital_entitlements is
 'Buyer access to digital assets, granted only when the Marketplace order transitions to paid.';

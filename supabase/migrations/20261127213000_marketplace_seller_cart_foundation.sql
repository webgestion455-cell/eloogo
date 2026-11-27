-- ElooGo Marketplace seller and buyer account foundation.
create table if not exists public.marketplace_seller_applications (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 seller_type text not null check (seller_type in ('external','eloogo')),
 business_name text not null check (length(trim(business_name)) between 2 and 120),
 contact_name text not null check (length(trim(contact_name)) between 2 and 120),
 contact_phone text not null check (length(trim(contact_phone)) between 6 and 40),
 email text, country text not null default 'BJ', city text, description text,
 existing_tenant_id uuid references public.tenants(id) on delete set null,
 status text not null default 'pending' check (status in ('pending','approved','rejected','needs_info')),
 review_note text, reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), unique(user_id)
);
create index if not exists marketplace_seller_applications_status_idx on public.marketplace_seller_applications(status,created_at desc);
create table if not exists public.marketplace_sellers (
 id uuid primary key default gen_random_uuid(), owner_user_id uuid not null references auth.users(id) on delete cascade,
 tenant_id uuid unique references public.tenants(id) on delete cascade,
 seller_type text not null check (seller_type in ('external','eloogo')),
 store_name text not null, store_slug text not null unique,
 description text, logo_url text, banner_url text, country text not null default 'BJ', city text, contact_phone text,
 status text not null default 'pending' check (status in ('pending','active','suspended','closed')),
 commission_rate numeric(5,2) not null default 5.00 check (commission_rate between 0 and 50),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check ((seller_type='external' and tenant_id is null) or (seller_type='eloogo' and tenant_id is not null)),
 check (store_slug ~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$')
);
create index if not exists marketplace_sellers_status_idx on public.marketplace_sellers(status,created_at desc);
create table if not exists public.marketplace_external_products (
 id uuid primary key default gen_random_uuid(), seller_id uuid not null references public.marketplace_sellers(id) on delete cascade,
 title text not null, description text not null default '', category text not null default '',
 price numeric(14,2) not null check (price>=0), currency text not null default 'XOF' check(currency ~ '^[A-Z]{3}$'),
 quantity integer not null default 0 check(quantity>=0), image_urls jsonb not null default '[]'::jsonb check(jsonb_typeof(image_urls)='array'),
 status text not null default 'pending' check(status in ('draft','pending','published','rejected','archived')),
 moderation_note text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists marketplace_external_products_public_idx on public.marketplace_external_products(status,category,created_at desc);
create table if not exists public.marketplace_carts (
 id uuid primary key default gen_random_uuid(), user_id uuid not null unique references auth.users(id) on delete cascade,
 currency text not null default 'XOF', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.marketplace_cart_items (
 id uuid primary key default gen_random_uuid(), cart_id uuid not null references public.marketplace_carts(id) on delete cascade,
 tenant_id uuid references public.tenants(id) on delete cascade, product_id uuid not null,
 seller_id uuid references public.marketplace_sellers(id) on delete cascade,
 quantity integer not null default 1 check(quantity between 1 and 99), created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check ((tenant_id is not null and seller_id is null) or (tenant_id is null and seller_id is not null)),
 unique(cart_id,product_id)
);
create table if not exists public.marketplace_favourites (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 tenant_id uuid references public.tenants(id) on delete cascade, product_id uuid not null,
 seller_id uuid references public.marketplace_sellers(id) on delete cascade, created_at timestamptz not null default now(),
 check ((tenant_id is not null and seller_id is null) or (tenant_id is null and seller_id is not null)),
 unique(user_id,product_id)
);
create index if not exists marketplace_favourites_user_idx on public.marketplace_favourites(user_id,created_at desc);
alter table public.marketplace_seller_applications enable row level security;
alter table public.marketplace_sellers enable row level security;
alter table public.marketplace_external_products enable row level security;
alter table public.marketplace_carts enable row level security;
alter table public.marketplace_cart_items enable row level security;
alter table public.marketplace_favourites enable row level security;
drop policy if exists marketplace_application_read_own on public.marketplace_seller_applications;
create policy marketplace_application_read_own on public.marketplace_seller_applications for select to authenticated using(user_id=auth.uid());
drop policy if exists marketplace_application_insert_own on public.marketplace_seller_applications;
create policy marketplace_application_insert_own on public.marketplace_seller_applications for insert to authenticated with check(user_id=auth.uid() and status='pending' and reviewed_by is null and reviewed_at is null);
drop policy if exists marketplace_seller_public_read on public.marketplace_sellers;
create policy marketplace_seller_public_read on public.marketplace_sellers for select to anon,authenticated using(status='active');
drop policy if exists marketplace_external_product_public_read on public.marketplace_external_products;
create policy marketplace_external_product_public_read on public.marketplace_external_products for select to anon,authenticated using(status='published' and exists(select 1 from public.marketplace_sellers s where s.id=seller_id and s.status='active'));
drop policy if exists marketplace_cart_own on public.marketplace_carts;
create policy marketplace_cart_own on public.marketplace_carts for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
drop policy if exists marketplace_cart_item_own on public.marketplace_cart_items;
create policy marketplace_cart_item_own on public.marketplace_cart_items for all to authenticated using(exists(select 1 from public.marketplace_carts c where c.id=cart_id and c.user_id=auth.uid())) with check(exists(select 1 from public.marketplace_carts c where c.id=cart_id and c.user_id=auth.uid()));
drop policy if exists marketplace_favourites_own on public.marketplace_favourites;
create policy marketplace_favourites_own on public.marketplace_favourites for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select on public.marketplace_sellers,public.marketplace_external_products to anon,authenticated;
grant select,insert on public.marketplace_seller_applications to authenticated;
grant select,insert,update,delete on public.marketplace_carts,public.marketplace_cart_items,public.marketplace_favourites to authenticated;
create or replace function public.submit_marketplace_seller_application(
 p_seller_type text,p_business_name text,p_contact_name text,p_contact_phone text,
 p_email text default null,p_country text default 'BJ',p_city text default null,p_description text default null,p_existing_tenant_id uuid default null
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
 if auth.uid() is null then raise exception 'authentication_required'; end if;
 if p_seller_type not in ('external','eloogo') then raise exception 'invalid_seller_type'; end if;
 if length(trim(coalesce(p_business_name,''))) not between 2 and 120 or length(trim(coalesce(p_contact_name,''))) not between 2 and 120 or length(trim(coalesce(p_contact_phone,''))) not between 6 and 40 then raise exception 'invalid_application'; end if;
 if p_seller_type='eloogo' then
  if p_existing_tenant_id is null or not exists(select 1 from public.tenant_members tm where tm.tenant_id=p_existing_tenant_id and tm.user_id=auth.uid()) then raise exception 'tenant_access_required'; end if;
 elsif p_existing_tenant_id is not null then raise exception 'unexpected_tenant'; end if;
 insert into public.marketplace_seller_applications(user_id,seller_type,business_name,contact_name,contact_phone,email,country,city,description,existing_tenant_id)
 values(auth.uid(),p_seller_type,trim(p_business_name),trim(p_contact_name),trim(p_contact_phone),nullif(trim(coalesce(p_email,'')),''),upper(left(coalesce(p_country,'BJ'),2)),nullif(trim(coalesce(p_city,'')),''),nullif(trim(coalesce(p_description,'')),''),p_existing_tenant_id)
 on conflict(user_id) do update set seller_type=excluded.seller_type,business_name=excluded.business_name,contact_name=excluded.contact_name,contact_phone=excluded.contact_phone,email=excluded.email,country=excluded.country,city=excluded.city,description=excluded.description,existing_tenant_id=excluded.existing_tenant_id,status='pending',review_note=null,reviewed_by=null,reviewed_at=null,updated_at=now()
 returning id into v_id;
 return v_id;
end; $$;
revoke all on function public.submit_marketplace_seller_application(text,text,text,text,text,text,text,text,uuid) from public;
grant execute on function public.submit_marketplace_seller_application(text,text,text,text,text,text,text,text,uuid) to authenticated;

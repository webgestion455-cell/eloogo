-- Canonical source snapshot for the ElooGo Marketplace operational layer.
-- This migration is intentionally additive and idempotent; base seller/cart tables
-- are created by 20261127213000_marketplace_seller_cart_foundation.sql.

alter table public.marketplace_seller_applications add column if not exists terms_accepted_at timestamptz;
alter table public.marketplace_sellers alter column commission_rate set default 0;
update public.marketplace_sellers set commission_rate=0 where seller_type='eloogo';
alter table public.marketplace_sellers add column if not exists shipping_fee numeric(14,2) not null default 0 check(shipping_fee>=0);
alter table public.marketplace_sellers add column if not exists payout_details jsonb not null default '{}'::jsonb;
alter table public.marketplace_sellers add column if not exists verified_at timestamptz;
alter table public.marketplace_external_products add column if not exists sku text;
alter table public.marketplace_external_products add column if not exists compare_at_price numeric(14,2);
alter table public.marketplace_external_products add column if not exists weight_grams integer;

create table if not exists public.marketplace_orders (
 id uuid primary key default gen_random_uuid(), buyer_user_id uuid not null references auth.users(id) on delete restrict,
 order_number bigint generated always as identity unique, currency text not null check(currency ~ '^[A-Z]{3}$'),
 subtotal numeric(14,2) not null default 0 check(subtotal>=0), shipping_total numeric(14,2) not null default 0 check(shipping_total>=0),
 discount_total numeric(14,2) not null default 0 check(discount_total>=0), total numeric(14,2) not null default 0 check(total>=0),
 payment_method text not null check(payment_method in ('cash_on_delivery','manual_transfer','mobile_money')),
 payment_status text not null default 'pending' check(payment_status in ('pending','awaiting_confirmation','paid','failed','refunded','partially_refunded')),
 status text not null default 'pending' check(status in ('pending','confirmed','processing','partially_shipped','shipped','delivered','cancelled','disputed')),
 buyer_name text not null, buyer_phone text not null, buyer_email text, shipping_address jsonb not null default '{}'::jsonb,
 buyer_note text, payment_reference text, payment_proof_url text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists marketplace_orders_buyer_idx on public.marketplace_orders(buyer_user_id,created_at desc);

create table if not exists public.marketplace_seller_orders (
 id uuid primary key default gen_random_uuid(), marketplace_order_id uuid not null references public.marketplace_orders(id) on delete cascade,
 seller_id uuid not null references public.marketplace_sellers(id) on delete restrict, tenant_id uuid references public.tenants(id) on delete restrict,
 order_number bigint generated always as identity unique, currency text not null check(currency ~ '^[A-Z]{3}$'),
 subtotal numeric(14,2) not null check(subtotal>=0), shipping_fee numeric(14,2) not null default 0 check(shipping_fee>=0),
 commission_rate numeric(5,2) not null check(commission_rate between 0 and 50), commission_amount numeric(14,2) not null check(commission_amount>=0),
 seller_net numeric(14,2) not null check(seller_net>=0), status text not null default 'pending'
 check(status in ('pending','confirmed','processing','ready_to_ship','shipped','delivered','cancelled','disputed')),
 payment_status text not null default 'pending' check(payment_status in ('pending','paid','refunded')),
 buyer_name text not null, buyer_phone text not null, shipping_address jsonb not null default '{}'::jsonb,
 seller_note text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists marketplace_seller_orders_seller_idx on public.marketplace_seller_orders(seller_id,created_at desc);
create index if not exists marketplace_seller_orders_parent_idx on public.marketplace_seller_orders(marketplace_order_id,created_at desc);
create table if not exists public.marketplace_order_items (
 id uuid primary key default gen_random_uuid(), seller_order_id uuid not null references public.marketplace_seller_orders(id) on delete cascade,
 tenant_id uuid references public.tenants(id) on delete restrict, seller_id uuid references public.marketplace_sellers(id) on delete restrict,
 product_id uuid not null, product_title text not null, product_image text, unit_price numeric(14,2) not null check(unit_price>=0),
 quantity integer not null check(quantity between 1 and 99), line_total numeric(14,2) not null check(line_total>=0), created_at timestamptz not null default now()
);
create index if not exists marketplace_order_items_seller_order_idx on public.marketplace_order_items(seller_order_id);
create index if not exists marketplace_order_items_product_idx on public.marketplace_order_items(product_id);
create table if not exists public.marketplace_shipments (
 id uuid primary key default gen_random_uuid(), seller_order_id uuid not null unique references public.marketplace_seller_orders(id) on delete cascade,
 carrier text, tracking_number text, tracking_url text, status text not null default 'preparing'
 check(status in ('preparing','ready','picked_up','in_transit','out_for_delivery','delivered','exception','returned')),
 estimated_delivery_at timestamptz, shipped_at timestamptz, delivered_at timestamptz,
 events jsonb not null default '[]'::jsonb, updated_at timestamptz not null default now()
);
create index if not exists marketplace_shipments_status_idx on public.marketplace_shipments(status,updated_at desc);
create table if not exists public.marketplace_reviews (
 id uuid primary key default gen_random_uuid(), buyer_user_id uuid not null references auth.users(id) on delete cascade,
 seller_id uuid not null references public.marketplace_sellers(id) on delete cascade, product_id uuid not null,
 seller_order_id uuid not null references public.marketplace_seller_orders(id) on delete cascade,
 rating integer not null check(rating between 1 and 5), title text, body text,
 status text not null default 'published' check(status in ('published','hidden','reported')),
 created_at timestamptz not null default now(), unique(buyer_user_id,product_id,seller_order_id)
);
create index if not exists marketplace_reviews_seller_idx on public.marketplace_reviews(seller_id,status,created_at desc);
create table if not exists public.marketplace_promotions (
 id uuid primary key default gen_random_uuid(), seller_id uuid references public.marketplace_sellers(id) on delete cascade,
 code text not null, discount_type text not null check(discount_type in ('percent','fixed')),
 discount_value numeric(14,2) not null check(discount_value>0), minimum_amount numeric(14,2) not null default 0 check(minimum_amount>=0),
 max_uses integer, uses integer not null default 0, starts_at timestamptz not null default now(), ends_at timestamptz,
 active boolean not null default true, created_at timestamptz not null default now(), unique(seller_id,code),
 check(max_uses is null or max_uses>0), check(ends_at is null or ends_at>starts_at),
 check((discount_type='percent' and discount_value<=100) or discount_type='fixed')
);
create index if not exists marketplace_promotions_seller_active_idx on public.marketplace_promotions(seller_id,active,starts_at,ends_at);
create table if not exists public.marketplace_payouts (
 id uuid primary key default gen_random_uuid(), seller_id uuid not null references public.marketplace_sellers(id) on delete restrict,
 amount numeric(14,2) not null check(amount>0), currency text not null check(currency ~ '^[A-Z]{3}$'),
 method text not null, destination jsonb not null default '{}'::jsonb,
 status text not null default 'requested' check(status in ('requested','approved','processing','paid','rejected')),
 reference text, admin_note text, requested_at timestamptz not null default now(), processed_at timestamptz
);
create index if not exists marketplace_payouts_seller_idx on public.marketplace_payouts(seller_id,requested_at desc);
create index if not exists marketplace_payouts_status_idx on public.marketplace_payouts(status,requested_at desc);

alter table public.marketplace_orders enable row level security;
alter table public.marketplace_seller_orders enable row level security;
alter table public.marketplace_order_items enable row level security;
alter table public.marketplace_shipments enable row level security;
alter table public.marketplace_reviews enable row level security;
alter table public.marketplace_promotions enable row level security;
alter table public.marketplace_payouts enable row level security;
grant select on public.marketplace_orders,public.marketplace_seller_orders,public.marketplace_order_items,public.marketplace_shipments,public.marketplace_reviews,public.marketplace_promotions,public.marketplace_payouts to authenticated;
grant select on public.marketplace_reviews,public.marketplace_promotions to anon;

create or replace function public.marketplace_is_staff(p_permission text default 'marketplace.manage')
returns boolean language sql stable security definer set search_path=public as $$ select public.claim_platform_admin() or public.claim_platform_staff_permission(p_permission); $$;
revoke all on function public.marketplace_is_staff(text) from public,anon;
grant execute on function public.marketplace_is_staff(text) to authenticated;

drop policy if exists marketplace_buyer_orders_read on public.marketplace_orders;
create policy marketplace_buyer_orders_read on public.marketplace_orders for select to authenticated using(buyer_user_id=auth.uid());
drop policy if exists marketplace_admin_orders_read on public.marketplace_orders;
create policy marketplace_admin_orders_read on public.marketplace_orders for select to authenticated using(public.marketplace_is_staff('marketplace.finance'));
drop policy if exists marketplace_seller_orders_read on public.marketplace_seller_orders;
create policy marketplace_seller_orders_read on public.marketplace_seller_orders for select to authenticated using(exists(select 1 from public.marketplace_sellers s where s.id=seller_id and s.owner_user_id=auth.uid()));
drop policy if exists marketplace_buyer_seller_orders_read on public.marketplace_seller_orders;
create policy marketplace_buyer_seller_orders_read on public.marketplace_seller_orders for select to authenticated using(exists(select 1 from public.marketplace_orders o where o.id=marketplace_order_id and o.buyer_user_id=auth.uid()));
drop policy if exists marketplace_admin_seller_orders_read on public.marketplace_seller_orders;
create policy marketplace_admin_seller_orders_read on public.marketplace_seller_orders for select to authenticated using(public.marketplace_is_staff('marketplace.finance'));
drop policy if exists marketplace_order_items_read on public.marketplace_order_items;
create policy marketplace_order_items_read on public.marketplace_order_items for select to authenticated using(exists(select 1 from public.marketplace_seller_orders so join public.marketplace_sellers s on s.id=so.seller_id where so.id=seller_order_id and (s.owner_user_id=auth.uid() or exists(select 1 from public.marketplace_orders o where o.id=so.marketplace_order_id and o.buyer_user_id=auth.uid()))));
drop policy if exists marketplace_shipments_read on public.marketplace_shipments;
create policy marketplace_shipments_read on public.marketplace_shipments for select to authenticated using(exists(select 1 from public.marketplace_seller_orders so join public.marketplace_sellers s on s.id=so.seller_id where so.id=seller_order_id and (s.owner_user_id=auth.uid() or exists(select 1 from public.marketplace_orders o where o.id=so.marketplace_order_id and o.buyer_user_id=auth.uid()))));
drop policy if exists marketplace_reviews_public_read on public.marketplace_reviews;
create policy marketplace_reviews_public_read on public.marketplace_reviews for select to anon,authenticated using(status='published');
drop policy if exists marketplace_promotions_public_read on public.marketplace_promotions;
create policy marketplace_promotions_public_read on public.marketplace_promotions for select to anon,authenticated using(active and starts_at<=now() and (ends_at is null or ends_at>now()));
drop policy if exists marketplace_payouts_seller_read on public.marketplace_payouts;
create policy marketplace_payouts_seller_read on public.marketplace_payouts for select to authenticated using(exists(select 1 from public.marketplace_sellers s where s.id=seller_id and s.owner_user_id=auth.uid()));
drop policy if exists marketplace_admin_payouts_read on public.marketplace_payouts;
create policy marketplace_admin_payouts_read on public.marketplace_payouts for select to authenticated using(public.marketplace_is_staff('marketplace.finance'));

create or replace function public.marketplace_is_staff(p_permission text default 'marketplace.manage')
returns boolean language sql stable security definer set search_path=public as $$ select public.claim_platform_admin() or public.claim_platform_staff_permission(p_permission); $$;
revoke all on function public.marketplace_is_staff(text) from public,anon;
grant execute on function public.marketplace_is_staff(text) to authenticated;

drop function if exists public.submit_marketplace_seller_application(text,text,text,text,text,text,text,text,uuid);
create or replace function public.submit_marketplace_seller_application(
 p_seller_type text,p_business_name text,p_contact_name text,p_contact_phone text,
 p_email text default null,p_country text default 'BJ',p_city text default null,p_description text default null,
 p_existing_tenant_id uuid default null,p_terms_accepted boolean default false
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
 if auth.uid() is null then raise exception 'authentication_required'; end if;
 if p_terms_accepted is not true then raise exception 'marketplace_terms_required'; end if;
 if p_seller_type not in ('external','eloogo') then raise exception 'invalid_seller_type'; end if;
 if length(trim(coalesce(p_business_name,''))) not between 2 and 120 or length(trim(coalesce(p_contact_name,''))) not between 2 and 120 or length(trim(coalesce(p_contact_phone,''))) not between 6 and 40 then raise exception 'invalid_application'; end if;
 if p_seller_type='eloogo' then
  if p_existing_tenant_id is null or not exists(select 1 from public.tenant_members where tenant_id=p_existing_tenant_id and user_id=auth.uid()) then raise exception 'tenant_access_required'; end if;
 elsif p_existing_tenant_id is not null then raise exception 'unexpected_tenant'; end if;
 insert into public.marketplace_seller_applications(user_id,seller_type,business_name,contact_name,contact_phone,email,country,city,description,existing_tenant_id,terms_accepted_at)
 values(auth.uid(),p_seller_type,trim(p_business_name),trim(p_contact_name),trim(p_contact_phone),nullif(trim(coalesce(p_email,'')),''),upper(left(coalesce(p_country,'BJ'),2)),nullif(trim(coalesce(p_city,'')),''),nullif(trim(coalesce(p_description,'')),''),p_existing_tenant_id,now())
 on conflict(user_id) do update set seller_type=excluded.seller_type,business_name=excluded.business_name,contact_name=excluded.contact_name,contact_phone=excluded.contact_phone,email=excluded.email,country=excluded.country,city=excluded.city,description=excluded.description,existing_tenant_id=excluded.existing_tenant_id,terms_accepted_at=now(),status='pending',review_note=null,reviewed_by=null,reviewed_at=null,updated_at=now()
 returning id into v_id;
 return v_id;
end; $$;
revoke all on function public.submit_marketplace_seller_application(text,text,text,text,text,text,text,text,uuid,boolean) from public,anon;
grant execute on function public.submit_marketplace_seller_application(text,text,text,text,text,text,text,text,uuid,boolean) to authenticated;

create or replace function public.marketplace_review_seller_application(p_application uuid,p_decision text,p_note text default null,p_commission numeric default 0)
returns uuid language plpgsql security definer set search_path=public as $$
declare a public.marketplace_seller_applications%rowtype; sid uuid; base_slug text; final_slug text; n int:=0;
begin
 if not public.marketplace_is_staff('marketplace.sellers') then raise exception 'forbidden'; end if;
 if p_decision not in ('approved','rejected','needs_info') or p_commission<0 or p_commission>50 then raise exception 'invalid_review'; end if;
 select * into a from public.marketplace_seller_applications where id=p_application for update;
 if not found then raise exception 'application_not_found'; end if;
 update public.marketplace_seller_applications set status=p_decision,review_note=nullif(trim(coalesce(p_note,'')),''),reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_application;
 if p_decision<>'approved' then return null; end if;
 if a.seller_type='eloogo' then
  if not exists(select 1 from public.tenant_members where tenant_id=a.existing_tenant_id and user_id=a.user_id) then raise exception 'tenant_access_required'; end if;
  select slug into final_slug from public.tenants where id=a.existing_tenant_id and status='active';
  if final_slug is null then raise exception 'tenant_not_active'; end if;
 else
  base_slug:=trim(both '-' from lower(regexp_replace(a.business_name,'[^a-zA-Z0-9]+','-','g')));
  if length(base_slug)<3 then base_slug:='boutique-'||substr(a.id::text,1,8); end if;
  final_slug:=left(base_slug,55);
  while exists(select 1 from public.marketplace_sellers where store_slug=final_slug) loop n:=n+1; final_slug:=left(base_slug,50)||'-'||n::text; end loop;
 end if;
 insert into public.marketplace_sellers(owner_user_id,tenant_id,seller_type,store_name,store_slug,description,country,city,contact_phone,status,commission_rate,verified_at)
 values(a.user_id,a.existing_tenant_id,a.seller_type,a.business_name,final_slug,a.description,a.country,a.city,a.contact_phone,'active',p_commission,now())
 on conflict(tenant_id) do update set owner_user_id=excluded.owner_user_id,status='active',commission_rate=excluded.commission_rate,verified_at=now()
 returning id into sid;
 return sid;
end; $$;
revoke all on function public.marketplace_review_seller_application(uuid,text,text,numeric) from public,anon;
grant execute on function public.marketplace_review_seller_application(uuid,text,text,numeric) to authenticated;

create or replace function public.marketplace_upsert_external_product(p_product uuid,p_title text,p_description text,p_category text,p_price numeric,p_currency text,p_quantity integer,p_images jsonb,p_status text default 'pending')
returns uuid language plpgsql security definer set search_path=public as $$
declare s public.marketplace_sellers%rowtype; v_id uuid;
begin
 select * into s from public.marketplace_sellers where owner_user_id=auth.uid() and status='active' and seller_type='external' limit 1;
 if not found then raise exception 'active_external_seller_required'; end if;
 if length(trim(coalesce(p_title,''))) not between 2 and 180 or p_price<0 or p_quantity<0 or p_quantity>100000 then raise exception 'invalid_product'; end if;
 if p_currency !~ '^[A-Z]{3}$' or jsonb_typeof(coalesce(p_images,'[]'::jsonb))<>'array' or jsonb_array_length(coalesce(p_images,'[]'::jsonb))>10 then raise exception 'invalid_product_media'; end if;
 if exists(select 1 from jsonb_array_elements_text(coalesce(p_images,'[]'::jsonb)) u where u !~* '^https://') then raise exception 'product_images_must_use_https'; end if;
 if p_status not in ('draft','pending') then raise exception 'invalid_product_status'; end if;
 if p_product is null then
  insert into public.marketplace_external_products(seller_id,title,description,category,price,currency,quantity,image_urls,status)
  values(s.id,trim(p_title),left(coalesce(p_description,''),5000),left(coalesce(p_category,''),80),p_price,p_currency,p_quantity,coalesce(p_images,'[]'::jsonb),p_status) returning id into v_id;
 else
  update public.marketplace_external_products set title=trim(p_title),description=left(coalesce(p_description,''),5000),category=left(coalesce(p_category,''),80),price=p_price,currency=p_currency,quantity=p_quantity,image_urls=coalesce(p_images,'[]'::jsonb),status=p_status,updated_at=now() where id=p_product and seller_id=s.id returning id into v_id;
  if v_id is null then raise exception 'product_not_found'; end if;
 end if;
 return v_id;
end; $$;
revoke all on function public.marketplace_upsert_external_product(uuid,text,text,text,numeric,text,integer,jsonb,text) from public,anon;
grant execute on function public.marketplace_upsert_external_product(uuid,text,text,text,numeric,text,integer,jsonb,text) to authenticated;

create or replace function public.marketplace_moderate_product(p_product uuid,p_decision text,p_note text default null)
returns boolean language plpgsql security definer set search_path=public as $$
begin
 if not public.marketplace_is_staff('marketplace.catalog') then raise exception 'forbidden'; end if;
 if p_decision not in ('published','rejected','archived') then raise exception 'invalid_decision'; end if;
 if p_decision='published' and not exists(select 1 from public.marketplace_external_products where id=p_product and quantity>0) then raise exception 'product_out_of_stock'; end if;
 update public.marketplace_external_products set status=p_decision,moderation_note=nullif(trim(coalesce(p_note,'')),''),updated_at=now() where id=p_product;
 return found;
end; $$;
revoke all on function public.marketplace_moderate_product(uuid,text,text) from public,anon;
grant execute on function public.marketplace_moderate_product(uuid,text,text) to authenticated;

create or replace function public.marketplace_cart_add(p_product uuid,p_quantity integer default 1)
returns uuid language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); cid uuid; tid uuid; sid uuid; qty integer;
begin
 if u is null then raise exception 'authentication_required'; end if;
 qty:=greatest(1,least(99,coalesce(p_quantity,1)));
 select r.tenant_id into tid from public.records r join public.tenants t on t.id=r.tenant_id join public.marketplace_sellers s on s.tenant_id=t.id and s.status='active'
 where r.id=p_product and r.kind='product' and r.is_public and t.status='active';
 if tid is null then select ep.seller_id into sid from public.marketplace_external_products ep join public.marketplace_sellers s on s.id=ep.seller_id where ep.id=p_product and ep.status='published' and s.status='active'; end if;
 if tid is null and sid is null then raise exception 'product_unavailable'; end if;
 insert into public.marketplace_carts(user_id) values(u) on conflict(user_id) do update set updated_at=now() returning id into cid;
 insert into public.marketplace_cart_items(cart_id,tenant_id,product_id,seller_id,quantity) values(cid,tid,p_product,sid,qty)
 on conflict(cart_id,product_id) do update set quantity=least(99,marketplace_cart_items.quantity+excluded.quantity),updated_at=now();
 return cid;
end; $$;
revoke all on function public.marketplace_cart_add(uuid,integer) from public,anon;
grant execute on function public.marketplace_cart_add(uuid,integer) to authenticated;

create or replace function public.marketplace_cart_get()
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare u uuid:=auth.uid(); result jsonb;
begin
 if u is null then raise exception 'authentication_required'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('product_id',ci.product_id,'quantity',ci.quantity,'tenant_id',ci.tenant_id,'seller_id',ci.seller_id,
  'title',coalesce(r.title,ep.title),'price',coalesce(r.amount,nullif(r.data->>'price','')::numeric,ep.price),
  'currency',coalesce(nullif(upper(trim(t.currency)),''),ep.currency,'XOF'),'image',coalesce(r.data->>'image',ep.image_urls->>0,''),'seller_name',coalesce(t.name,s.store_name),
  'seller_slug',coalesce(t.slug,s.store_slug),'source_type',case when ci.tenant_id is null then 'external' else 'eloogo' end,'shipping_fee',coalesce(s.shipping_fee,0))), '[]'::jsonb)
 into result from public.marketplace_carts c join public.marketplace_cart_items ci on ci.cart_id=c.id
 left join public.records r on r.id=ci.product_id and r.kind='product' left join public.tenants t on t.id=ci.tenant_id
 left join public.marketplace_external_products ep on ep.id=ci.product_id left join public.marketplace_sellers s on s.id=ci.seller_id or s.tenant_id=ci.tenant_id
 where c.user_id=u;
 return result;
end; $$;
revoke all on function public.marketplace_cart_get() from public,anon;
grant execute on function public.marketplace_cart_get() to authenticated;

create or replace function public.marketplace_cart_update(p_product uuid,p_quantity integer)
returns boolean language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null then raise exception 'authentication_required'; end if;
 if p_quantity<0 or p_quantity>99 then raise exception 'invalid_quantity'; end if;
 if p_quantity=0 then delete from public.marketplace_cart_items ci using public.marketplace_carts c where ci.cart_id=c.id and c.user_id=auth.uid() and ci.product_id=p_product;
 else update public.marketplace_cart_items ci set quantity=p_quantity,updated_at=now() from public.marketplace_carts c where ci.cart_id=c.id and c.user_id=auth.uid() and ci.product_id=p_product; end if;
 return true;
end; $$;
revoke all on function public.marketplace_cart_update(uuid,integer) from public,anon;
grant execute on function public.marketplace_cart_update(uuid,integer) to authenticated;

create or replace function public.marketplace_checkout(p_items jsonb,p_name text,p_phone text,p_email text,p_address jsonb,p_payment_method text,p_note text default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare u uuid:=auth.uid(); oid uuid; cur text; grp record; ln jsonb; prod record; qty int; sub numeric; fee numeric; com numeric; soid uuid; arr jsonb; cnt int:=0; grand numeric:=0; ship numeric:=0;
begin
 if u is null then raise exception 'authentication_required'; end if;
 if length(trim(coalesce(p_name,'')))<2 or length(trim(coalesce(p_phone,'')))<6 then raise exception 'buyer_contact_required'; end if;
 if jsonb_typeof(coalesce(p_items,'[]'::jsonb))<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>40 then raise exception 'invalid_cart'; end if;
 if p_payment_method<>'cash_on_delivery' then raise exception 'payment_method_not_configured'; end if;
 if jsonb_typeof(coalesce(p_address,'{}'::jsonb))<>'object' then raise exception 'invalid_address'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) i where
  not exists(select 1 from public.records r join public.tenants t on t.id=r.tenant_id join public.marketplace_sellers s on s.tenant_id=t.id and s.status='active' where r.id=(i->>'product_id')::uuid and r.kind='product' and r.is_public and t.status='active')
  and not exists(select 1 from public.marketplace_external_products ep join public.marketplace_sellers s on s.id=ep.seller_id and s.status='active' where ep.id=(i->>'product_id')::uuid and ep.status='published')) then raise exception 'item_unavailable'; end if;
 select coalesce(nullif(upper(trim(t.currency)),''),upper(ep.currency),'XOF') into cur from jsonb_array_elements(p_items) i
 left join public.records r on r.id=(i->>'product_id')::uuid and r.kind='product' left join public.tenants t on t.id=r.tenant_id
 left join public.marketplace_external_products ep on ep.id=(i->>'product_id')::uuid limit 1;
 if cur is null then raise exception 'invalid_cart'; end if;
 insert into public.marketplace_orders(buyer_user_id,currency,payment_method,payment_status,status,buyer_name,buyer_phone,buyer_email,shipping_address,buyer_note)
 values(u,cur,'cash_on_delivery','pending','pending',trim(p_name),trim(p_phone),nullif(trim(coalesce(p_email,'')),''),coalesce(p_address,'{}'::jsonb),nullif(trim(coalesce(p_note,'')),'')) returning id into oid;
 for grp in
  select r.tenant_id,coalesce(ep.seller_id,es.id) seller_id,coalesce(nullif(upper(trim(t.currency)),''),upper(ep.currency),'XOF') currency,coalesce(es.commission_rate,0) commission_rate,coalesce(es.shipping_fee,0) shipping_fee
  from jsonb_array_elements(p_items) i left join public.records r on r.id=(i->>'product_id')::uuid and r.kind='product'
  left join public.tenants t on t.id=r.tenant_id and t.status='active'
  left join public.marketplace_external_products ep on ep.id=(i->>'product_id')::uuid and ep.status='published'
  left join public.marketplace_sellers es on es.id=ep.seller_id or es.tenant_id=r.tenant_id
  group by r.tenant_id,ep.seller_id,es.id,t.currency,ep.currency,es.commission_rate,es.shipping_fee
 loop
  if grp.seller_id is null or grp.currency<>cur then raise exception 'seller_or_currency_invalid'; end if;
  sub:=0; fee:=grp.shipping_fee; arr:='[]'::jsonb;
  for ln in select * from jsonb_array_elements(p_items) loop
   qty:=greatest(1,least(99,coalesce((ln->>'quantity')::int,1)));
   select r.id,r.tenant_id,r.title,coalesce(r.amount,nullif(r.data->>'price','')::numeric,0) price,nullif(trim(coalesce(r.data->>'quantity','')),'')::int stock,
    coalesce(r.data->>'image','') image,r.status,t.status tenant_status into prod
   from public.records r join public.tenants t on t.id=r.tenant_id join public.marketplace_sellers es on es.tenant_id=r.tenant_id and es.status='active'
   where r.id=(ln->>'product_id')::uuid and r.kind='product' and r.is_public and r.tenant_id=grp.tenant_id and es.id=grp.seller_id for update of r;
   if not found then select ep.id,null::uuid,ep.title,ep.price,ep.quantity,coalesce(ep.image_urls->>0,''),'en stock','active' into prod
    from public.marketplace_external_products ep where ep.id=(ln->>'product_id')::uuid and ep.seller_id=grp.seller_id and ep.status='published' for update; end if;
   if not found then continue; end if;
   if prod.tenant_status<>'active' or lower(coalesce(prod.status,'')) in ('rupture','archivé','archive','archived','indisponible') then raise exception 'item_unavailable'; end if;
   if prod.stock is not null and prod.stock<qty then raise exception 'insufficient_stock'; end if;
   if prod.stock is null and prod.tenant_id is not null and lower(coalesce(prod.status,'')) not in ('en stock','disponible') then raise exception 'item_unavailable'; end if;
   if prod.price<0 then raise exception 'invalid_price'; end if;
   if prod.tenant_id is not null then
    if prod.stock is not null then update public.records set data=jsonb_set(data,'{quantity}',to_jsonb((prod.stock-qty)::text),true),status=case when prod.stock-qty=0 then 'rupture' else status end,updated_at=now() where id=prod.id; end if;
   else update public.marketplace_external_products set quantity=quantity-qty,updated_at=now() where id=prod.id; end if;
   sub:=sub+prod.price*qty; arr:=arr||jsonb_build_array(jsonb_build_object('id',prod.id,'title',prod.title,'price',prod.price,'qty',qty,'image',prod.image));
  end loop;
  if jsonb_array_length(arr)=0 then continue; end if;
  com:=round(sub*grp.commission_rate/100,2);
  insert into public.marketplace_seller_orders(marketplace_order_id,seller_id,tenant_id,currency,subtotal,shipping_fee,commission_rate,commission_amount,seller_net,buyer_name,buyer_phone,shipping_address)
  values(oid,grp.seller_id,grp.tenant_id,cur,sub,fee,grp.commission_rate,com,greatest(0,sub-com+fee),trim(p_name),trim(p_phone),coalesce(p_address,'{}'::jsonb)) returning id into soid;
  insert into public.marketplace_order_items(seller_order_id,tenant_id,seller_id,product_id,product_title,product_image,unit_price,quantity,line_total)
  select soid,grp.tenant_id,grp.seller_id,(x->>'id')::uuid,x->>'title',x->>'image',(x->>'price')::numeric,(x->>'qty')::int,(x->>'price')::numeric*(x->>'qty')::int from jsonb_array_elements(arr) x;
  insert into public.marketplace_shipments(seller_order_id) values(soid);
  cnt:=cnt+1; grand:=grand+sub; ship:=ship+fee;
 end loop;
 if cnt=0 then raise exception 'no_valid_items'; end if;
 update public.marketplace_orders set subtotal=grand,shipping_total=ship,total=grand+ship,updated_at=now() where id=oid;
 delete from public.marketplace_cart_items ci using public.marketplace_carts c where ci.cart_id=c.id and c.user_id=u;
 return jsonb_build_object('order_id',oid,'order_number',(select order_number from public.marketplace_orders where id=oid),'seller_orders',cnt,'currency',cur,'subtotal',grand,'shipping',ship,'total',grand+ship);
end; $$;
revoke all on function public.marketplace_checkout(jsonb,text,text,text,jsonb,text,text) from public,anon;
grant execute on function public.marketplace_checkout(jsonb,text,text,text,jsonb,text,text) to authenticated;

create or replace function public.marketplace_seller_update_order(p_order uuid,p_status text,p_note text default null,p_carrier text default null,p_tracking text default null,p_tracking_url text default null)
returns boolean language plpgsql security definer set search_path=public as $$
declare parent_id uuid; old_status text; it record;
begin
 if p_status not in ('confirmed','processing','ready_to_ship','shipped','delivered','cancelled') then raise exception 'invalid_status'; end if;
 select so.status,so.marketplace_order_id into old_status,parent_id from public.marketplace_seller_orders so join public.marketplace_sellers s on s.id=so.seller_id
 where so.id=p_order and s.owner_user_id=auth.uid() and s.status='active' for update of so;
 if not found then raise exception 'seller_order_not_found'; end if;
 if old_status in ('delivered','cancelled') then raise exception 'order_already_final'; end if;
 if p_status='cancelled' and old_status in ('shipped','ready_to_ship') then raise exception 'shipment_already_started'; end if;
 if p_status='cancelled' then
  for it in select * from public.marketplace_order_items where seller_order_id=p_order loop
   if it.tenant_id is not null then
    update public.records set data=jsonb_set(data,'{quantity}',to_jsonb((coalesce(nullif(trim(data->>'quantity'),'')::integer,0)+it.quantity)::text),true),
     status=case when lower(coalesce(status,''))='rupture' then 'en stock' else status end,updated_at=now()
    where id=it.product_id and tenant_id=it.tenant_id and nullif(trim(data->>'quantity'),'') is not null;
   else update public.marketplace_external_products set quantity=quantity+it.quantity,updated_at=now() where id=it.product_id and seller_id=it.seller_id; end if;
  end loop;
 end if;
 update public.marketplace_seller_orders set status=p_status,seller_note=nullif(trim(coalesce(p_note,'')),''),updated_at=now() where id=p_order;
 if p_status in ('ready_to_ship','shipped','delivered') then
  insert into public.marketplace_shipments(seller_order_id,carrier,tracking_number,tracking_url,status,shipped_at,delivered_at,events,updated_at)
  values(p_order,p_carrier,p_tracking,p_tracking_url,case when p_status='ready_to_ship' then 'ready' when p_status='shipped' then 'in_transit' else 'delivered' end,
   case when p_status in ('shipped','delivered') then now() end,case when p_status='delivered' then now() end,
   jsonb_build_array(jsonb_build_object('status',p_status,'at',now(),'note',nullif(trim(coalesce(p_note,'')),''))),now())
  on conflict(seller_order_id) do update set carrier=coalesce(excluded.carrier,marketplace_shipments.carrier),tracking_number=coalesce(excluded.tracking_number,marketplace_shipments.tracking_number),
   tracking_url=coalesce(excluded.tracking_url,marketplace_shipments.tracking_url),status=excluded.status,shipped_at=coalesce(excluded.shipped_at,marketplace_shipments.shipped_at),
   delivered_at=coalesce(excluded.delivered_at,marketplace_shipments.delivered_at),events=marketplace_shipments.events||excluded.events,updated_at=now();
 else update public.marketplace_shipments set events=events||jsonb_build_array(jsonb_build_object('status',p_status,'at',now())),updated_at=now() where seller_order_id=p_order; end if;
 update public.marketplace_orders o set status=case
  when not exists(select 1 from public.marketplace_seller_orders so where so.marketplace_order_id=parent_id and so.status<>'delivered') then 'delivered'
  when not exists(select 1 from public.marketplace_seller_orders so where so.marketplace_order_id=parent_id and so.status not in ('cancelled','delivered')) then 'cancelled'
  when exists(select 1 from public.marketplace_seller_orders so where so.marketplace_order_id=parent_id and so.status in ('shipped','delivered')) then 'partially_shipped'
  when exists(select 1 from public.marketplace_seller_orders so where so.marketplace_order_id=parent_id and so.status in ('confirmed','processing','ready_to_ship')) then 'processing'
  else 'pending' end,updated_at=now() where o.id=parent_id;
 return true;
end; $$;
revoke all on function public.marketplace_seller_update_order(uuid,text,text,text,text,text) from public,anon;
grant execute on function public.marketplace_seller_update_order(uuid,text,text,text,text,text) to authenticated;

create or replace function public.marketplace_submit_review(p_seller_order uuid,p_product uuid,p_rating int,p_title text,p_body text)
returns uuid language plpgsql security definer set search_path=public as $$
declare sid uuid; rid uuid;
begin
 select so.seller_id into sid from public.marketplace_seller_orders so join public.marketplace_orders o on o.id=so.marketplace_order_id
 join public.marketplace_order_items i on i.seller_order_id=so.id and i.product_id=p_product
 where so.id=p_seller_order and o.buyer_user_id=auth.uid() and so.status='delivered';
 if sid is null then raise exception 'verified_purchase_required'; end if;
 insert into public.marketplace_reviews(buyer_user_id,seller_id,product_id,seller_order_id,rating,title,body)
 values(auth.uid(),sid,p_product,p_seller_order,p_rating,nullif(trim(coalesce(p_title,'')),''),nullif(trim(coalesce(p_body,'')),'')) returning id into rid;
 return rid;
end; $$;
revoke all on function public.marketplace_submit_review(uuid,uuid,integer,text,text) from public,anon;
grant execute on function public.marketplace_submit_review(uuid,uuid,integer,text,text) to authenticated;

create or replace function public.marketplace_seller_dashboard()
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare s public.marketplace_sellers%rowtype; result jsonb; cur text;
begin
 select * into s from public.marketplace_sellers where owner_user_id=auth.uid() and status='active' limit 1;
 if not found then raise exception 'seller_account_not_active'; end if;
 select coalesce(nullif(upper(trim(t.currency)),''),(select upper(ep.currency) from public.marketplace_external_products ep where ep.seller_id=s.id limit 1),'XOF')
 into cur from (select 1) x left join public.tenants t on t.id=s.tenant_id;
 select jsonb_build_object('seller',to_jsonb(s),'currency',cur,'products',(select count(*) from public.marketplace_external_products where seller_id=s.id),
  'pending_products',(select count(*) from public.marketplace_external_products where seller_id=s.id and status='pending'),
  'orders',(select count(*) from public.marketplace_seller_orders where seller_id=s.id),
  'open_orders',(select count(*) from public.marketplace_seller_orders where seller_id=s.id and status not in ('delivered','cancelled')),
  'gross_sales',(select coalesce(sum(subtotal),0) from public.marketplace_seller_orders where seller_id=s.id and status<>'cancelled'),
  'commission_total',(select coalesce(sum(commission_amount),0) from public.marketplace_seller_orders where seller_id=s.id and status<>'cancelled'),
  'payouts_pending',(select coalesce(sum(amount),0) from public.marketplace_payouts where seller_id=s.id and status in ('requested','approved','processing'))) into result;
 return result;
end; $$;
revoke all on function public.marketplace_seller_dashboard() from public,anon;
grant execute on function public.marketplace_seller_dashboard() to authenticated;

create or replace function public.marketplace_request_payout(p_amount numeric,p_currency text,p_method text,p_destination jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare s public.marketplace_sellers%rowtype; bal numeric; pid uuid; expected_currency text;
begin
 select * into s from public.marketplace_sellers where owner_user_id=auth.uid() and status='active' for update;
 if not found then raise exception 'seller_account_not_active'; end if;
 select coalesce(nullif(upper(trim(t.currency)),''),(select upper(ep.currency) from public.marketplace_external_products ep where ep.seller_id=s.id limit 1),'XOF')
 into expected_currency from (select 1) x left join public.tenants t on t.id=s.tenant_id;
 if p_currency<>expected_currency then raise exception 'currency_mismatch'; end if;
 select coalesce(sum(seller_net),0)-coalesce((select sum(amount) from public.marketplace_payouts where seller_id=s.id and status in ('requested','approved','processing','paid')),0)
 into bal from public.marketplace_seller_orders where seller_id=s.id and payment_status='paid' and status='delivered';
 if p_amount<=0 or p_amount>bal then raise exception 'insufficient_available_balance'; end if;
 insert into public.marketplace_payouts(seller_id,amount,currency,method,destination) values(s.id,p_amount,p_currency,p_method,coalesce(p_destination,'{}'::jsonb)) returning id into pid;
 return pid;
end; $$;
revoke all on function public.marketplace_request_payout(numeric,text,text,jsonb) from public,anon;
grant execute on function public.marketplace_request_payout(numeric,text,text,jsonb) to authenticated;

drop function if exists public.marketplace_seller_update_profile(text,numeric,text,jsonb);
create or replace function public.marketplace_seller_update_profile(p_description text,p_shipping_fee numeric,p_phone text,p_payout_details jsonb,p_logo_url text default null,p_banner_url text default null)
returns boolean language plpgsql security definer set search_path=public as $$
begin
 if p_shipping_fee<0 or p_shipping_fee>1000000 then raise exception 'invalid_shipping_fee'; end if;
 if (nullif(trim(coalesce(p_logo_url,'')),'') is not null and trim(p_logo_url)!~* '^https://') or (nullif(trim(coalesce(p_banner_url,'')),'') is not null and trim(p_banner_url)!~* '^https://') then raise exception 'store_images_must_use_https'; end if;
 update public.marketplace_sellers set description=left(coalesce(p_description,''),1500),shipping_fee=p_shipping_fee,contact_phone=nullif(trim(coalesce(p_phone,'')),''),
 payout_details=coalesce(p_payout_details,'{}'::jsonb),logo_url=nullif(trim(coalesce(p_logo_url,'')),''),banner_url=nullif(trim(coalesce(p_banner_url,'')),''),
 updated_at=now() where owner_user_id=auth.uid() and status='active';
 if not found then raise exception 'seller_account_not_active'; end if;
 return true;
end; $$;
revoke all on function public.marketplace_seller_update_profile(text,numeric,text,jsonb,text,text) from public,anon;
grant execute on function public.marketplace_seller_update_profile(text,numeric,text,jsonb,text,text) to authenticated;

create or replace function public.marketplace_admin_review_payment(p_order uuid,p_paid boolean,p_reference text default null,p_note text default null)
returns boolean language plpgsql security definer set search_path=public as $$
begin
 if not public.marketplace_is_staff('marketplace.finance') then raise exception 'forbidden'; end if;
 update public.marketplace_orders set payment_status=case when p_paid then 'paid' else 'failed' end,
 payment_reference=nullif(trim(coalesce(p_reference,'')),''),updated_at=now() where id=p_order and payment_status in ('pending','awaiting_confirmation','failed');
 if not found then raise exception 'order_not_payable'; end if;
 update public.marketplace_seller_orders set payment_status=case when p_paid then 'paid' else 'pending' end,updated_at=now() where marketplace_order_id=p_order;
 return true;
end; $$;
revoke all on function public.marketplace_admin_review_payment(uuid,boolean,text,text) from public,anon;
grant execute on function public.marketplace_admin_review_payment(uuid,boolean,text,text) to authenticated;

create or replace function public.marketplace_admin_process_payout(p_payout uuid,p_status text,p_reference text default null,p_note text default null)
returns boolean language plpgsql security definer set search_path=public as $$
begin
 if not public.marketplace_is_staff('marketplace.finance') then raise exception 'forbidden'; end if;
 if p_status not in ('approved','processing','paid','rejected') then raise exception 'invalid_payout_status'; end if;
 update public.marketplace_payouts set status=p_status,reference=nullif(trim(coalesce(p_reference,'')),''),admin_note=nullif(trim(coalesce(p_note,'')),''),processed_at=case when p_status in ('paid','rejected') then now() else processed_at end
 where id=p_payout and status in ('requested','approved','processing');
 if not found then raise exception 'payout_not_found_or_final'; end if;
 return true;
end; $$;
revoke all on function public.marketplace_admin_process_payout(uuid,text,text,text) from public,anon;
grant execute on function public.marketplace_admin_process_payout(uuid,text,text,text) to authenticated;

create or replace function public.marketplace_admin_set_commission(p_seller uuid,p_rate numeric)
returns boolean language plpgsql security definer set search_path=public as $$
begin
 if not public.marketplace_is_staff('marketplace.finance') then raise exception 'forbidden'; end if;
 if p_rate<0 or p_rate>50 then raise exception 'invalid_commission_rate'; end if;
 update public.marketplace_sellers set commission_rate=p_rate,updated_at=now() where id=p_seller;
 return found;
end; $$;
revoke all on function public.marketplace_admin_set_commission(uuid,numeric) from public,anon;
grant execute on function public.marketplace_admin_set_commission(uuid,numeric) to authenticated;

create or replace function public.marketplace_archive_external_product(p_product uuid)
returns boolean language plpgsql security definer set search_path=public as $$
begin
 update public.marketplace_external_products ep set status='archived',updated_at=now()
 from public.marketplace_sellers s where ep.id=p_product and ep.seller_id=s.id and s.owner_user_id=auth.uid() and s.status='active';
 if not found then raise exception 'product_not_found'; end if;
 return true;
end; $$;
revoke all on function public.marketplace_archive_external_product(uuid) from public,anon;
grant execute on function public.marketplace_archive_external_product(uuid) to authenticated;

drop function if exists public.get_marketplace_catalog(text,text,integer,integer);
create function public.get_marketplace_catalog(p_search text default null,p_category text default null,p_limit integer default 48,p_offset integer default 0)
returns table(product_id uuid,tenant_id uuid,seller_id uuid,source_type text,tenant_name text,tenant_slug text,title text,amount numeric,currency text,category text,image_url text,description text,created_at timestamptz)
language sql stable security definer set search_path=public as $$
 select x.product_id,x.tenant_id,x.seller_id,x.source_type,x.tenant_name,x.tenant_slug,x.title,x.amount,x.currency,x.category,x.image_url,x.description,x.created_at
 from (
  select r.id product_id,t.id tenant_id,ms.id seller_id,'eloogo'::text source_type,t.name tenant_name,t.slug tenant_slug,r.title,r.amount,
   coalesce(nullif(trim(r.data->>'currency'),''),nullif(trim(t.currency),''),'XOF') currency,coalesce(r.data->>'category','') category,
   coalesce(nullif(r.data->>'image_url',''),nullif(r.data->>'image','')) image_url,left(coalesce(r.data->>'description',''),500) description,r.created_at
  from public.records r join public.tenants t on t.id=r.tenant_id join public.marketplace_sellers ms on ms.tenant_id=t.id and ms.status='active'
  where r.kind='product' and r.is_public is true and t.status='active' and exists(select 1 from public.sites st where st.tenant_id=t.id and st.published is not null)
  union all
  select ep.id,null::uuid,s.id,'external'::text,s.store_name,s.store_slug,ep.title,ep.price,ep.currency,ep.category,coalesce(ep.image_urls->>0,''),left(ep.description,500),ep.created_at
  from public.marketplace_external_products ep join public.marketplace_sellers s on s.id=ep.seller_id where ep.status='published' and s.status='active'
 ) x
 where (nullif(trim(p_search),'') is null or x.title ilike '%'||left(trim(p_search),100)||'%' or x.description ilike '%'||left(trim(p_search),100)||'%' or x.tenant_name ilike '%'||left(trim(p_search),100)||'%')
 and (nullif(trim(p_category),'') is null or lower(x.category)=lower(trim(p_category)))
 order by x.created_at desc limit greatest(1,least(coalesce(p_limit,48),100)) offset greatest(0,least(coalesce(p_offset,0),10000));
$$;
revoke all on function public.get_marketplace_catalog(text,text,integer,integer) from public;
grant execute on function public.get_marketplace_catalog(text,text,integer,integer) to anon,authenticated;

drop policy if exists marketplace_admin_applications_read on public.marketplace_seller_applications;
create policy marketplace_admin_applications_read on public.marketplace_seller_applications for select to authenticated using(public.marketplace_is_staff('marketplace.sellers'));
drop policy if exists marketplace_admin_external_products_read on public.marketplace_external_products;
create policy marketplace_admin_external_products_read on public.marketplace_external_products for select to authenticated using(public.marketplace_is_staff('marketplace.catalog'));
drop policy if exists marketplace_external_product_owner_read on public.marketplace_external_products;
create policy marketplace_external_product_owner_read on public.marketplace_external_products for select to authenticated using(exists(select 1 from public.marketplace_sellers s where s.id=seller_id and s.owner_user_id=auth.uid()));
drop policy if exists marketplace_admin_sellers_read on public.marketplace_sellers;
create policy marketplace_admin_sellers_read on public.marketplace_sellers for select to authenticated using(public.marketplace_is_staff('marketplace.sellers'));

drop policy if exists marketplace_admin_payouts_read on public.marketplace_payouts;
create policy marketplace_admin_payouts_read on public.marketplace_payouts for select to authenticated using(public.marketplace_is_staff('marketplace.finance'));

insert into public.marketplace_sellers(owner_user_id,tenant_id,seller_type,store_name,store_slug,description,country,city,contact_phone,status,commission_rate,verified_at)
select t.created_by,t.id,'eloogo',t.name,
 case when not exists(select 1 from public.marketplace_sellers x where x.store_slug=t.slug) then t.slug else left(t.slug,32)||'-'||substr(t.id::text,1,6) end,
 null,t.country,t.city,t.phone,'active',0,now()
from public.tenants t where t.status='active' and t.created_by is not null
 and exists(select 1 from public.sites st where st.tenant_id=t.id and st.published is not null)
 and not exists(select 1 from public.marketplace_sellers x where x.tenant_id=t.id)
 and not exists(select 1 from public.marketplace_sellers x where x.store_slug=left(t.slug,32)||'-'||substr(t.id::text,1,6))
on conflict(tenant_id) do nothing;

revoke select on public.marketplace_sellers from anon,authenticated;
grant select(id,tenant_id,seller_type,store_name,store_slug,description,logo_url,banner_url,country,city,contact_phone,status,commission_rate,shipping_fee,verified_at,created_at,updated_at)
on public.marketplace_sellers to anon,authenticated;

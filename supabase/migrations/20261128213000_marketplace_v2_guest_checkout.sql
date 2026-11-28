-- Atomic checkout: server-only, gated by country, category commissions and seller shipping rates.
begin;
alter table public.mp_orders add column if not exists shipping_address jsonb not null default '{}'::jsonb;
alter table public.mp_orders add constraint mp_orders_shipping_address_object check(jsonb_typeof(shipping_address)='object');

create table if not exists public.mp_shipping_rates (
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null references public.mp_stores(id) on delete cascade,
 destination_country_code char(2) not null references public.mp_countries(country_code),
 currency char(3) not null,
 price_minor bigint not null check(price_minor>=0),
 delivery_min_days integer not null default 1 check(delivery_min_days between 0 and 90),
 delivery_max_days integer not null default 7 check(delivery_max_days between delivery_min_days and 120),
 active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(store_id,destination_country_code,currency),
 constraint mp_shipping_rates_currency_upper check(currency=upper(currency))
);
alter table public.mp_shipping_rates enable row level security;
revoke all on public.mp_shipping_rates from anon,authenticated;
grant all on public.mp_shipping_rates to service_role;

create or replace function public.mp_create_checkout_order(
 p_buyer_user_id uuid,
 p_buyer_email text,
 p_cart_id uuid,
 p_currency char(3),
 p_idempotency_key text,
 p_shipping_address jsonb,
 p_payment_provider text
) returns jsonb
language plpgsql
security definer
set search_path=pg_catalog,public
as $$
declare
 v_cart public.mp_carts;
 v_country public.mp_countries;
 v_order public.mp_orders;
 v_item record;
 v_rate integer;
 v_shipping public.mp_shipping_rates;
 v_order_number text;
 v_subtotal bigint:=0;
 v_shipping_total bigint:=0;
 v_commission bigint:=0;
 v_line_total bigint;
 v_commission_line bigint;
 v_seller_net bigint;
 v_store_subtotal bigint;
 v_store_commission bigint;
 v_store_shipping bigint;
 v_seller_order public.mp_seller_orders;
 v_seller public.mp_seller_accounts;
 v_store public.mp_stores;
 v_variant public.mp_product_variants;
 v_inventory public.mp_inventory;
 v_existing public.mp_orders;
begin
 if auth.role() <> 'service_role' then raise exception 'marketplace_service_role_required'; end if;
 if p_buyer_email is null or length(p_buyer_email)>254 then raise exception 'marketplace_buyer_required'; end if;
 if p_buyer_user_id is null and coalesce(length(p_shipping_address->>'guestTokenHash'),0)<>64 then raise exception 'marketplace_guest_access_required'; end if;
 if p_payment_provider<>'fedapay' then raise exception 'marketplace_payment_method_unavailable'; end if;
 if p_idempotency_key is null or length(p_idempotency_key) not between 16 and 160 then raise exception 'marketplace_idempotency_key_invalid'; end if;
 if jsonb_typeof(p_shipping_address)<>'object' or p_shipping_address->>'countryCode' is null then raise exception 'marketplace_shipping_address_invalid'; end if;
 select * into v_existing from public.mp_orders where idempotency_key=p_idempotency_key;
 if found then
   if (p_buyer_user_id is not null and v_existing.buyer_user_id<>p_buyer_user_id) or (p_buyer_user_id is null and v_existing.guest_access_token_hash is distinct from p_shipping_address->>'guestTokenHash') then raise exception 'marketplace_idempotency_conflict'; end if;
   return jsonb_build_object('order_id',v_existing.id,'order_number',v_existing.order_number,'status',v_existing.status,'grand_total_minor',v_existing.grand_total_minor,'currency',v_existing.currency,'idempotent_replay',true);
 end if;
 select * into v_country from public.mp_countries where country_code=(p_shipping_address->>'countryCode')::char(2) for share;
 if not found or not v_country.enabled or not v_country.payments_ready or not v_country.seller_payouts_ready or not v_country.shipping_ready or not v_country.compliance_reviewed then raise exception 'marketplace_checkout_country_closed'; end if;
 select * into v_cart from public.mp_carts where id=p_cart_id and status='active' and ((p_buyer_user_id is not null and buyer_user_id=p_buyer_user_id) or (p_buyer_user_id is null and guest_session_hash=p_shipping_address->>'guestTokenHash')) for update;
 if not found or v_cart.currency<>p_currency then raise exception 'marketplace_cart_currency_mismatch'; end if;
 if not exists(select 1 from public.mp_cart_items where cart_id=v_cart.id) then raise exception 'marketplace_cart_empty'; end if;

 -- Validate all cart lines and compute a frozen commission + shipping quote before any write.
 for v_item in
  select ci.id cart_item_id,ci.quantity,p.id product_id,p.title,p.category_id,p.currency,p.price_minor product_price,
         p.product_status,st.id store_id,st.name store_name,st.country_code store_country,st.status store_status,
         sa.id seller_id,sa.status seller_status,sa.verification_status,
         pv.id variant_id,pv.sku,pv.price_minor variant_price,pv.active variant_active,
         inv.quantity_available,inv.quantity_reserved
  from public.mp_cart_items ci
  join public.mp_product_variants pv on pv.id=ci.variant_id
  join public.mp_products p on p.id=pv.product_id
  join public.mp_stores st on st.id=p.store_id
  join public.mp_seller_accounts sa on sa.id=st.seller_account_id
  join public.mp_inventory inv on inv.variant_id=pv.id
  where ci.cart_id=v_cart.id
  order by st.id,pv.id
 loop
  if v_item.product_status<>'published' or v_item.store_status<>'published' or v_item.seller_status<>'active' or v_item.verification_status<>'verified' or not v_item.variant_active then raise exception 'marketplace_product_unavailable'; end if;
  if v_item.currency<>p_currency then raise exception 'marketplace_currency_mismatch'; end if;
  if v_item.quantity_available-v_item.quantity_reserved<v_item.quantity then raise exception 'marketplace_insufficient_stock'; end if;
  select cr.rate_bps into v_rate from public.mp_commission_rules cr
   where cr.category_id=v_item.category_id and cr.enabled=true and cr.effective_from<=now()
     and (cr.effective_until is null or cr.effective_until>now())
     and (cr.country_code=(p_shipping_address->>'countryCode')::char(2) or cr.country_code is null)
   order by (cr.country_code is null) asc,cr.effective_from desc limit 1;
  if v_rate is null then raise exception 'marketplace_commission_not_configured'; end if;
  v_line_total:=coalesce(v_item.variant_price,v_item.product_price)*v_item.quantity;
  v_commission_line:=floor((v_line_total::numeric*v_rate+5000)/10000)::bigint;
  v_subtotal:=v_subtotal+v_line_total;
  v_commission:=v_commission+v_commission_line;
 end loop;

 -- Every seller must have an explicit destination/currency shipping price.
 for v_store in
  select distinct st.* from public.mp_cart_items ci
  join public.mp_product_variants pv on pv.id=ci.variant_id
  join public.mp_products p on p.id=pv.product_id
  join public.mp_stores st on st.id=p.store_id
  where ci.cart_id=v_cart.id
 loop
  select * into v_shipping from public.mp_shipping_rates
   where store_id=v_store.id and destination_country_code=(p_shipping_address->>'countryCode')::char(2)
    and currency=p_currency and active=true;
  if not found then raise exception 'marketplace_shipping_rate_missing'; end if;
  v_shipping_total:=v_shipping_total+v_shipping.price_minor;
 end loop;
 if v_subtotal+v_shipping_total<=0 then raise exception 'marketplace_order_total_invalid'; end if;

 v_order_number:='EGM-'||to_char(now(),'YYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
 insert into public.mp_orders(order_number,buyer_user_id,buyer_email,guest_access_token_hash,currency,subtotal_minor,shipping_total_minor,tax_total_minor,discount_total_minor,grand_total_minor,status,idempotency_key,shipping_address)
 values(v_order_number,p_buyer_user_id,lower(p_buyer_email),case when p_buyer_user_id is null then p_shipping_address->>'guestTokenHash' else null end,p_currency,v_subtotal,v_shipping_total,0,0,v_subtotal+v_shipping_total,'pending_payment',p_idempotency_key,p_shipping_address-'guestTokenHash')
 returning * into v_order;

 for v_store in
  select distinct st.* from public.mp_cart_items ci
  join public.mp_product_variants pv on pv.id=ci.variant_id
  join public.mp_products p on p.id=pv.product_id
  join public.mp_stores st on st.id=p.store_id
  where ci.cart_id=v_cart.id
 loop
  select sa.* into v_seller from public.mp_seller_accounts sa where sa.id=v_store.seller_account_id;
  select coalesce(sum(coalesce(pv.price_minor,p.price_minor)*ci.quantity),0) into v_store_subtotal
   from public.mp_cart_items ci join public.mp_product_variants pv on pv.id=ci.variant_id join public.mp_products p on p.id=pv.product_id
   where ci.cart_id=v_cart.id and p.store_id=v_store.id;
  select coalesce(sum(floor(((coalesce(pv.price_minor,p.price_minor)*ci.quantity)::numeric*cr.rate_bps+5000)/10000)::bigint),0) into v_store_commission
   from public.mp_cart_items ci join public.mp_product_variants pv on pv.id=ci.variant_id join public.mp_products p on p.id=pv.product_id
   join lateral (select rate_bps from public.mp_commission_rules cr where cr.category_id=p.category_id and cr.enabled=true and cr.effective_from<=now() and (cr.effective_until is null or cr.effective_until>now()) and (cr.country_code=(p_shipping_address->>'countryCode')::char(2) or cr.country_code is null) order by (cr.country_code is null) asc,cr.effective_from desc limit 1) cr on true
   where ci.cart_id=v_cart.id and p.store_id=v_store.id;
  select price_minor into v_store_shipping from public.mp_shipping_rates where store_id=v_store.id and destination_country_code=(p_shipping_address->>'countryCode')::char(2) and currency=p_currency and active=true;
  v_seller_net:=v_store_subtotal-v_store_commission+v_store_shipping;
  insert into public.mp_seller_orders(order_id,seller_account_id,store_id,currency,subtotal_minor,shipping_minor,commission_minor,seller_net_minor,status)
  values(v_order.id,v_seller.id,v_store.id,p_currency,v_store_subtotal,v_store_shipping,v_store_commission,v_seller_net,'pending_payment')
  returning * into v_seller_order;

  for v_item in
   select ci.quantity,p.id product_id,p.title,p.category_id,p.currency,p.price_minor product_price,pv.id variant_id,pv.sku,pv.price_minor variant_price
   from public.mp_cart_items ci join public.mp_product_variants pv on pv.id=ci.variant_id join public.mp_products p on p.id=pv.product_id
   where ci.cart_id=v_cart.id and p.store_id=v_store.id
  loop
   select cr.rate_bps into v_rate from public.mp_commission_rules cr where cr.category_id=v_item.category_id and cr.enabled=true and cr.effective_from<=now() and (cr.effective_until is null or cr.effective_until>now()) and (cr.country_code=(p_shipping_address->>'countryCode')::char(2) or cr.country_code is null) order by (cr.country_code is null) asc,cr.effective_from desc limit 1;
   v_line_total:=coalesce(v_item.variant_price,v_item.product_price)*v_item.quantity;
   v_commission_line:=floor((v_line_total::numeric*v_rate+5000)/10000)::bigint;
   insert into public.mp_order_items(seller_order_id,product_id,variant_id,product_title_snapshot,sku_snapshot,quantity,unit_price_minor,line_total_minor,currency,category_id_snapshot,commission_rate_bps,commission_minor,seller_net_minor)
   values(v_seller_order.id,v_item.product_id,v_item.variant_id,v_item.title,v_item.sku,v_item.quantity,coalesce(v_item.variant_price,v_item.product_price),v_line_total,p_currency,v_item.category_id,v_rate,v_commission_line,v_line_total-v_commission_line);
   update public.mp_inventory set quantity_available=quantity_available-v_item.quantity,updated_at=now() where variant_id=v_item.variant_id and quantity_available-quantity_reserved>=v_item.quantity;
   if not found then raise exception 'marketplace_insufficient_stock'; end if;
  end loop;
  insert into public.mp_shipments(seller_order_id,management_mode,status)
  values(v_seller_order.id,'seller','pending');
 end loop;

 insert into public.mp_payment_attempts(order_id,provider,idempotency_key,amount_minor,currency,status)
 values(v_order.id,p_payment_provider,p_idempotency_key||':payment',v_order.grand_total_minor,p_currency,'pending');
 update public.mp_carts set status='converted',updated_at=now() where id=v_cart.id;
 return jsonb_build_object('order_id',v_order.id,'order_number',v_order.order_number,'status',v_order.status,'grand_total_minor',v_order.grand_total_minor,'currency',v_order.currency,'payment_method',p_payment_provider,'idempotent_replay',false);
end;
$$;
revoke all on function public.mp_create_checkout_order(uuid,text,uuid,char,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.mp_create_checkout_order(uuid,text,uuid,char,text,jsonb,text) to service_role;
commit;
-- Digital and physical Marketplace checkout rules.
-- Existing products remain physical; digital orders never persist delivery addresses.
alter table public.mp_orders alter column shipping_address drop not null;
alter table public.mp_orders drop constraint if exists mp_orders_shipping_address_object;
alter table public.mp_orders add constraint mp_orders_shipping_address_object check (shipping_address is null or jsonb_typeof(shipping_address)='object');
alter table public.mp_orders add column if not exists billing_details jsonb not null default '{}'::jsonb;
update public.mp_commission_rules set rate_bps=599
where enabled=true and effective_from<=now() and (effective_until is null or effective_until>now());

do $digital_checkout$
declare
 d text:=pg_get_functiondef('public.mp_create_checkout_order_legacy(uuid,text,uuid,character,text,jsonb,text)'::regprocedure);
 old text;
begin
 old:=' v_existing public.mp_orders;'||E'\n'||'begin'||E'\n';
 if position(old in d)=0 then raise exception 'digital checkout declaration anchor missing'; end if;
 d:=replace(d,old,' v_existing public.mp_orders;'||E'\n'||' v_has_physical boolean:=false;'||E'\n'||'begin'||E'\n');
 old:=' if p_payment_provider<>''fedapay'' then raise exception ''marketplace_payment_method_unavailable''; end if;'||E'\n';
 if position(old in d)=0 then raise exception 'digital checkout payment anchor missing'; end if;
 d:=replace(d,old,old||' select exists(select 1 from public.mp_cart_items ci join public.mp_product_variants pv on pv.id=ci.variant_id join public.mp_products p on p.id=pv.product_id where ci.cart_id=p_cart_id and p.product_type=''physical'') into v_has_physical;'||E'\n');
 old:=' if not found or not v_country.enabled or not v_country.payments_ready or not v_country.seller_payouts_ready or not v_country.shipping_ready or not v_country.compliance_reviewed then raise exception ''marketplace_checkout_country_closed''; end if;';
 if position(old in d)=0 then raise exception 'digital checkout country anchor missing'; end if;
 d:=replace(d,old,' if not found or not v_country.enabled or not v_country.payments_ready or not v_country.seller_payouts_ready or (v_has_physical and not v_country.shipping_ready) or not v_country.compliance_reviewed then raise exception ''marketplace_checkout_country_closed''; end if;');
 old:='         p.product_status,st.id store_id,st.name store_name,st.country_code store_country,st.status store_status,';
 if position(old in d)=0 then raise exception 'digital checkout product select anchor missing'; end if;
 d:=replace(d,old,'         p.product_status,p.product_type,st.id store_id,st.name store_name,st.country_code store_country,st.status store_status,');
 old:='  if v_item.quantity_available-v_item.quantity_reserved<v_item.quantity then raise exception ''marketplace_insufficient_stock''; end if;'||E'\n';
 if position(old in d)=0 then raise exception 'digital checkout stock anchor missing'; end if;
 d:=replace(d,old,'  if v_item.product_type=''physical'' and v_item.quantity_available-v_item.quantity_reserved<v_item.quantity then raise exception ''marketplace_insufficient_stock''; end if;'||E'\n'||'  if v_item.product_type=''digital'' and not exists(select 1 from public.mp_digital_assets da where da.product_id=v_item.product_id and da.active=true) then raise exception ''marketplace_digital_file_missing''; end if;'||E'\n');
 old:='  select cr.rate_bps into v_rate from public.mp_commission_rules cr'||E'\n'||'   where cr.category_id=v_item.category_id and cr.enabled=true and cr.effective_from<=now()'||E'\n'||'     and (cr.effective_until is null or cr.effective_until>now())'||E'\n'||'     and (cr.country_code=(p_shipping_address->>''countryCode'')::char(2) or cr.country_code is null)'||E'\n'||'   order by (cr.country_code is null) asc,cr.effective_from desc limit 1;'||E'\n'||'  if v_rate is null then raise exception ''marketplace_commission_not_configured''; end if;';
 if position(old in d)=0 then raise exception 'digital checkout commission anchor missing'; end if;
 d:=replace(d,old,'  v_rate:=599;');
 old:=' -- Every seller must have an explicit destination/currency shipping price.'||E'\n'||' for v_store in'||E'\n'||'  select distinct st.* from public.mp_cart_items ci'||E'\n'||'  join public.mp_product_variants pv on pv.id=ci.variant_id'||E'\n'||'  join public.mp_products p on p.id=pv.product_id'||E'\n'||'  join public.mp_stores st on st.id=p.store_id'||E'\n'||'  where ci.cart_id=v_cart.id'||E'\n'||' loop'||E'\n'||'  select * into v_shipping from public.mp_shipping_rates'||E'\n'||'   where store_id=v_store.id and destination_country_code=(p_shipping_address->>''countryCode'')::char(2)'||E'\n'||'    and currency=p_currency and active=true;'||E'\n'||'  if not found then raise exception ''marketplace_shipping_rate_missing''; end if;'||E'\n'||'  v_shipping_total:=v_shipping_total+v_shipping.price_minor;'||E'\n'||' end loop;';
 if position(old in d)=0 then raise exception 'digital checkout shipping loop anchor missing'; end if;
 d:=replace(d,old,' -- Shipping applies only to physical products.'||E'\n'||' if v_has_physical then'||E'\n'||'  for v_store in select distinct st.* from public.mp_cart_items ci join public.mp_product_variants pv on pv.id=ci.variant_id join public.mp_products p on p.id=pv.product_id join public.mp_stores st on st.id=p.store_id where ci.cart_id=v_cart.id and p.product_type=''physical'''||E'\n'||'  loop'||E'\n'||'   select * into v_shipping from public.mp_shipping_rates where store_id=v_store.id and destination_country_code=(p_shipping_address->>''countryCode'')::char(2) and currency=p_currency and active=true;'||E'\n'||'   if not found then raise exception ''marketplace_shipping_rate_missing''; end if;'||E'\n'||'   v_shipping_total:=v_shipping_total+v_shipping.price_minor;'||E'\n'||'  end loop;'||E'\n'||' end if;');
 old:='insert into public.mp_orders(order_number,buyer_user_id,buyer_email,guest_access_token_hash,currency,subtotal_minor,shipping_total_minor,tax_total_minor,discount_total_minor,grand_total_minor,status,idempotency_key,shipping_address)'||E'\n'||' values(v_order_number,p_buyer_user_id,lower(p_buyer_email),case when p_buyer_user_id is null then p_shipping_address->>''guestTokenHash'' else null end,p_currency,v_subtotal,v_shipping_total,0,0,v_subtotal+v_shipping_total,''pending_payment'',p_idempotency_key,p_shipping_address-''guestTokenHash'')';
 if position(old in d)=0 then
  old:='insert into public.mp_orders(order_number,buyer_user_id,buyer_email,guest_access_token_hash,currency,subtotal_minor,shipping_total_minor,tax_total_minor,discount_total_minor,grand_total_minor,status,idempotency_key,shipping_address)'||E'\n'||' values(v_order_number,p_buyer_user_id,lower(p_buyer_email),case when p_buyer_user_id is null then p_shipping_address->>''guestTokenHash'' else null end,p_currency,v_subtotal,v_shipping_total,0,0,v_subtotal+v_shipping_total,''pending_payment'',p_idempotency_key,case when v_has_physical then p_shipping_address-''guestTokenHash''-''shippingDistancesKm''-''secureRequestDigest'' else null end)';
 end if;
 if position(old in d)=0 then raise exception 'digital checkout order insert anchor missing'; end if;
 d:=replace(d,old,'insert into public.mp_orders(order_number,buyer_user_id,buyer_email,guest_access_token_hash,currency,subtotal_minor,shipping_total_minor,tax_total_minor,discount_total_minor,grand_total_minor,status,idempotency_key,shipping_address,billing_details)'||E'\n'||' values(v_order_number,p_buyer_user_id,lower(p_buyer_email),case when p_buyer_user_id is null then p_shipping_address->>''guestTokenHash'' else null end,p_currency,v_subtotal,v_shipping_total,0,0,v_subtotal+v_shipping_total,''pending_payment'',p_idempotency_key,case when v_has_physical then p_shipping_address-''guestTokenHash''-''shippingDistancesKm''-''secureRequestDigest'' else null end,jsonb_build_object(''fullName'',p_shipping_address->>''fullName'',''phone'',p_shipping_address->>''phone'',''countryCode'',p_shipping_address->>''countryCode''))');
 old:='  select price_minor into v_store_shipping from public.mp_shipping_rates where store_id=v_store.id and destination_country_code=(p_shipping_address->>''countryCode'')::char(2) and currency=p_currency and active=true;'||E'\n';
 if position(old in d)=0 then raise exception 'digital checkout seller shipping anchor missing'; end if;
 d:=replace(d,old,'  v_store_shipping:=0;'||E'\n'||'  if exists(select 1 from public.mp_cart_items ci join public.mp_product_variants pv on pv.id=ci.variant_id join public.mp_products p on p.id=pv.product_id where ci.cart_id=v_cart.id and p.store_id=v_store.id and p.product_type=''physical'') then'||E'\n'||'   select price_minor into v_store_shipping from public.mp_shipping_rates where store_id=v_store.id and destination_country_code=(p_shipping_address->>''countryCode'')::char(2) and currency=p_currency and active=true;'||E'\n'||'   if not found then raise exception ''marketplace_shipping_rate_missing''; end if;'||E'\n'||'  end if;'||E'\n');
 old:='  select coalesce(sum(floor(((coalesce(pv.price_minor,p.price_minor)*ci.quantity)::numeric*cr.rate_bps+5000)/10000)::bigint),0) into v_store_commission'||E'\n'||'   from public.mp_cart_items ci join public.mp_product_variants pv on pv.id=ci.variant_id join public.mp_products p on p.id=pv.product_id'||E'\n'||'   join lateral (select rate_bps from public.mp_commission_rules cr where cr.category_id=p.category_id and cr.enabled=true and cr.effective_from<=now() and (cr.effective_until is null or cr.effective_until>now()) and (cr.country_code=(p_shipping_address->>''countryCode'')::char(2) or cr.country_code is null) order by (cr.country_code is null) asc,cr.effective_from desc limit 1) cr on true'||E'\n'||'   where ci.cart_id=v_cart.id and p.store_id=v_store.id;';
 if position(old in d)=0 then raise exception 'digital checkout seller commission anchor missing'; end if;
 d:=replace(d,old,'  select coalesce(sum(floor(((coalesce(pv.price_minor,p.price_minor)*ci.quantity)::numeric*599+5000)/10000)::bigint),0) into v_store_commission'||E'\n'||'   from public.mp_cart_items ci join public.mp_product_variants pv on pv.id=ci.variant_id join public.mp_products p on p.id=pv.product_id'||E'\n'||'   where ci.cart_id=v_cart.id and p.store_id=v_store.id;');
 old:='   select cr.rate_bps into v_rate from public.mp_commission_rules cr where cr.category_id=v_item.category_id and cr.enabled=true and cr.effective_from<=now() and (cr.effective_until is null or cr.effective_until>now()) and (cr.country_code=(p_shipping_address->>''countryCode'')::char(2) or cr.country_code is null) order by (cr.country_code is null) asc,cr.effective_from desc limit 1;';
 if position(old in d)=0 then raise exception 'digital checkout item commission anchor missing'; end if;
 d:=replace(d,old,'   v_rate:=599;');
 old:='   update public.mp_inventory set quantity_available=quantity_available-v_item.quantity,updated_at=now() where variant_id=v_item.variant_id and quantity_available-quantity_reserved>=v_item.quantity;'||E'\n'||'   if not found then raise exception ''marketplace_insufficient_stock''; end if;'||E'\n'||'  end loop;'||E'\n'||'  insert into public.mp_shipments(seller_order_id,management_mode,status)'||E'\n'||'  values(v_seller_order.id,''seller'',''pending'');';
 if position(old in d)=0 then raise exception 'digital checkout inventory/shipment anchor missing'; end if;
 d:=replace(d,old,'   if v_item.product_type=''physical'' then'||E'\n'||'    update public.mp_inventory set quantity_available=quantity_available-v_item.quantity,updated_at=now() where variant_id=v_item.variant_id and quantity_available-quantity_reserved>=v_item.quantity;'||E'\n'||'    if not found then raise exception ''marketplace_insufficient_stock''; end if;'||E'\n'||'   end if;'||E'\n'||'  end loop;'||E'\n'||'  if exists(select 1 from public.mp_cart_items ci join public.mp_product_variants pv on pv.id=ci.variant_id join public.mp_products p on p.id=pv.product_id where ci.cart_id=v_cart.id and p.store_id=v_store.id and p.product_type=''physical'') then'||E'\n'||'   insert into public.mp_shipments(seller_order_id,management_mode,status) values(v_seller_order.id,''seller'',''pending'');'||E'\n'||'  end if;');
 old:='   select ci.quantity,p.id product_id,p.title,p.category_id,p.currency,p.price_minor product_price,pv.id variant_id,pv.sku,pv.price_minor variant_price';
 if position(old in d)=0 then raise exception 'digital checkout item type select anchor missing'; end if;
 d:=replace(d,old,'   select ci.quantity,p.id product_id,p.title,p.category_id,p.currency,p.price_minor product_price,p.product_type,pv.id variant_id,pv.sku,pv.price_minor variant_price');
 execute d;
end $digital_checkout$;

do $digital_wrapper$
declare d text:=pg_get_functiondef('public.mp_create_checkout_order(uuid,text,uuid,character,text,jsonb,text)'::regprocedure); old text;
begin
 old:='  v_digest text;'||E'\n'||'begin'||E'\n';
 if position(old in d)=0 then raise exception 'digital wrapper declaration anchor missing'; end if;
 d:=replace(d,old,'  v_digest text;'||E'\n'||'  v_has_physical boolean:=false;'||E'\n'||'begin'||E'\n');
 old:='  if nullif(p_shipping_address->>''latitude'','''') is null'||E'\n'||'     or nullif(p_shipping_address->>''longitude'','''') is null then'||E'\n'||'    raise exception ''marketplace_shipping_destination_coordinates_required'';'||E'\n'||'  end if;';
 if position(old in d)=0 then raise exception 'digital wrapper coordinates anchor missing'; end if;
 d:=replace(d,old,'  select exists(select 1 from public.mp_cart_items ci join public.mp_product_variants pv on pv.id=ci.variant_id join public.mp_products p on p.id=pv.product_id where ci.cart_id=p_cart_id and p.product_type=''physical'') into v_has_physical;'||E'\n'||'  if v_has_physical and (nullif(p_shipping_address->>''latitude'','''') is null or nullif(p_shipping_address->>''longitude'','''') is null) then raise exception ''marketplace_shipping_destination_coordinates_required''; end if;');
 old:='    join public.mp_seller_accounts sa on sa.id=st.seller_account_id'||E'\n'||'    where ci.cart_id=p_cart_id order by st.id'||E'\n'||'  loop';
 if position(old in d)=0 then raise exception 'digital wrapper shipping route anchor missing'; end if;
 d:=replace(d,old,'    join public.mp_seller_accounts sa on sa.id=st.seller_account_id'||E'\n'||'    where ci.cart_id=p_cart_id and p.product_type=''physical'' order by st.id'||E'\n'||'  loop');
 execute d;
end $digital_wrapper$;

do $digital_cart$
declare d text:=pg_get_functiondef('public.mp_set_cart_item(uuid,uuid,integer)'::regprocedure); old text;
begin
 old:='  v_stock integer;'||E'\n';
 if position(old in d)=0 then raise exception 'digital cart variable anchor missing'; end if;
 d:=replace(d,old,old||'  v_product_type text;'||E'\n');
 old:='  select p.currency, (i.quantity_available - i.quantity_reserved)'||E'\n'||'    into v_currency, v_stock';
 if position(old in d)=0 then raise exception 'digital cart select anchor missing'; end if;
 d:=replace(d,old,'  select p.currency, (i.quantity_available - i.quantity_reserved),p.product_type'||E'\n'||'    into v_currency, v_stock,v_product_type');
 old:='  if v_stock < p_quantity then raise exception ''marketplace_insufficient_stock''; end if;';
 if position(old in d)=0 then raise exception 'digital cart stock anchor missing'; end if;
 d:=replace(d,old,'  if v_product_type=''physical'' and v_stock < p_quantity then raise exception ''marketplace_insufficient_stock''; end if;'||E'\n'||'  if v_product_type=''digital'' and not exists(select 1 from public.mp_digital_assets da join public.mp_product_variants pv on pv.product_id=da.product_id where pv.id=p_variant_id and da.active=true) then raise exception ''marketplace_digital_file_missing''; end if;');
 execute d;
end $digital_cart$;

-- Bridge Marketplace v2 settlements into the existing ElooGo tenant finance and payout workflows.
begin;

alter table public.mp_seller_accounts
  add column if not exists tenant_id uuid references public.tenants(id) on delete set null;
create unique index if not exists mp_seller_accounts_tenant_unique
  on public.mp_seller_accounts(tenant_id) where tenant_id is not null;

-- Link a seller only when their account owner has exactly one active ElooGo tenant.
update public.mp_seller_accounts s
set tenant_id = owned.tenant_id
from (
  select created_by as owner_user_id, min(id::text)::uuid as tenant_id
  from public.tenants
  where status = 'active' and created_by is not null
  group by created_by
  having count(*) = 1
) owned
where s.owner_user_id = owned.owner_user_id and s.tenant_id is null;

-- New seller accounts inherit a tenant only when the relationship is unambiguous.
create or replace function public.mp_create_seller_and_store(
  p_owner_user_id uuid,p_seller_kind text,p_country_code character,p_display_name text,
  p_legal_name text,p_store_name text,p_store_slug text,p_description text
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $function$
declare
  v_seller public.mp_seller_accounts;
  v_store public.mp_stores;
  v_tenant_id uuid;
begin
  if p_owner_user_id is null then raise exception 'marketplace_owner_required'; end if;
  if p_seller_kind not in ('individual','professional','business') then raise exception 'marketplace_seller_kind_invalid'; end if;
  if length(trim(p_display_name)) not between 2 and 120 then raise exception 'marketplace_display_name_invalid'; end if;
  if length(trim(p_store_name)) not between 2 and 120 then raise exception 'marketplace_store_name_invalid'; end if;
  if p_store_slug !~ '^[a-z0-9]+([a-z0-9-]*[a-z0-9])?$' then raise exception 'marketplace_store_slug_invalid'; end if;
  if not exists(select 1 from public.mp_countries where country_code=p_country_code and seller_onboarding_enabled=true) then
    raise exception 'marketplace_seller_country_not_open';
  end if;

  select min(id::text)::uuid into v_tenant_id
  from public.tenants where created_by=p_owner_user_id and status='active'
  having count(*)=1;

  insert into public.mp_seller_accounts(owner_user_id,tenant_id,seller_kind,country_code,display_name,legal_name)
  values(p_owner_user_id,v_tenant_id,p_seller_kind,p_country_code,trim(p_display_name),nullif(trim(p_legal_name),''))
  returning * into v_seller;

  insert into public.mp_stores(seller_account_id,country_code,slug,name,description,status)
  values(v_seller.id,p_country_code,lower(p_store_slug),trim(p_store_name),nullif(trim(p_description),''),'draft')
  returning * into v_store;

  if v_tenant_id is not null then
    insert into public.merchant_payment_settings(tenant_id,enabled,collection_mode,settings,updated_at)
    values(v_tenant_id,true,'platform_authorized',jsonb_build_object('marketplace_enabled',true,'default_provider','fedapay'),now())
    on conflict(tenant_id) do update
      set enabled=true,settings=coalesce(public.merchant_payment_settings.settings,'{}'::jsonb)||jsonb_build_object('marketplace_enabled',true),
          updated_at=now();
  end if;

  return jsonb_build_object(
    'seller',jsonb_build_object('id',v_seller.id,'seller_kind',v_seller.seller_kind,'country_code',v_seller.country_code,
      'display_name',v_seller.display_name,'verification_status',v_seller.verification_status,'status',v_seller.status,'tenant_id',v_seller.tenant_id),
    'store',jsonb_build_object('id',v_store.id,'slug',v_store.slug,'name',v_store.name,'status',v_store.status)
  );
end;
$function$;

-- Ensure the current seller uses ElooGo collection until a seller explicitly configures direct collection.
insert into public.merchant_payment_settings(tenant_id,enabled,collection_mode,settings,updated_at)
select s.tenant_id,true,'platform_authorized',jsonb_build_object('marketplace_enabled',true,'default_provider','fedapay'),now()
from public.mp_seller_accounts s where s.tenant_id is not null
on conflict(tenant_id) do update
set settings=coalesce(public.merchant_payment_settings.settings,'{}'::jsonb)||jsonb_build_object('marketplace_enabled',true),
    updated_at=now();

alter table public.mp_seller_payouts
  add column if not exists saas_payout_request_id uuid references public.payout_requests(id) on delete restrict;
create unique index if not exists mp_seller_payouts_saas_request_unique
  on public.mp_seller_payouts(saas_payout_request_id) where saas_payout_request_id is not null;

-- The Marketplace payout request is created atomically with the existing ElooGo Finance payout request.
create or replace function public.mp_request_seller_payout(
  p_seller_account_id uuid,p_owner_user_id uuid,p_amount_minor bigint,p_currency char(3),
  p_payout_method text,p_recipient_name text,p_recipient_phone text,p_recipient_operator text,
  p_bank_name text,p_bank_iban text,p_idempotency_key text
) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public as $function$
declare
  v_seller public.mp_seller_accounts;
  v_payout public.mp_seller_payouts;
  v_request public.payout_requests;
  v_balance bigint;
  v_pending bigint;
  v_amount numeric;
begin
  if p_owner_user_id is null or p_amount_minor is null or p_amount_minor<=0 then raise exception 'marketplace_payout_input_invalid'; end if;
  if p_currency<>'XOF' then raise exception 'marketplace_payout_currency_unsupported'; end if;
  if p_payout_method not in ('mobile_money','bank_transfer') then raise exception 'marketplace_payout_method_invalid'; end if;
  if p_idempotency_key is null or length(p_idempotency_key) not between 16 and 160 then raise exception 'marketplace_payout_idempotency_invalid'; end if;
  if length(trim(coalesce(p_recipient_name,''))) not between 2 and 120 then raise exception 'marketplace_payout_recipient_required'; end if;
  if p_payout_method='mobile_money' and (length(trim(coalesce(p_recipient_phone,'')))<6 or length(trim(coalesce(p_recipient_phone,'')))>30
    or length(trim(coalesce(p_recipient_operator,'')))<2) then raise exception 'marketplace_payout_mobile_destination_required'; end if;
  if p_payout_method='bank_transfer' and (length(trim(coalesce(p_bank_name,'')))<2 or length(trim(coalesce(p_bank_iban,'')))<8 or length(trim(coalesce(p_bank_iban,'')))>80) then
    raise exception 'marketplace_payout_bank_destination_required';
  end if;

  select * into v_seller from public.mp_seller_accounts
  where id=p_seller_account_id and owner_user_id=p_owner_user_id for update;
  if not found or v_seller.status<>'active' or v_seller.verification_status<>'verified' then raise exception 'marketplace_seller_not_verified'; end if;
  if v_seller.tenant_id is null then raise exception 'marketplace_seller_tenant_link_required'; end if;

  select * into v_payout from public.mp_seller_payouts where idempotency_key=p_idempotency_key;
  if found then
    if v_payout.seller_account_id<>v_seller.id or v_payout.amount_minor<>p_amount_minor or v_payout.currency<>p_currency then raise exception 'marketplace_payout_idempotency_conflict'; end if;
    return jsonb_build_object('id',v_payout.id,'status',v_payout.status,'amount_minor',v_payout.amount_minor,'currency',v_payout.currency,'payout_request_id',v_payout.saas_payout_request_id,'idempotent_replay',true);
  end if;

  select coalesce(sum(case when le.direction='credit' then le.amount_minor else -le.amount_minor end),0)
  into v_balance
  from public.mp_ledger_entries le join public.mp_seller_orders so on so.id=le.seller_order_id
  where so.seller_account_id=v_seller.id and so.currency=p_currency and so.status='delivered' and le.account_kind='seller_payable';

  select coalesce(sum(amount_minor),0) into v_pending
  from public.mp_seller_payouts
  where seller_account_id=v_seller.id and currency=p_currency and status in ('requested','approved','processing');
  if p_amount_minor>greatest(0,v_balance-v_pending) then raise exception 'marketplace_payout_amount_exceeds_balance'; end if;

  insert into public.mp_seller_payouts(seller_account_id,currency,amount_minor,status,payout_method,idempotency_key)
  values(v_seller.id,p_currency,p_amount_minor,'requested',p_payout_method,p_idempotency_key)
  returning * into v_payout;

  v_amount:=p_amount_minor::numeric; -- XOF has zero minor-unit decimals.
  insert into public.payout_requests(tenant_id,amount,currency,method,recipient_phone,recipient_operator,recipient_name,bank_name,bank_iban,status,created_by)
  values(v_seller.tenant_id,v_amount,p_currency::text,p_payout_method,
    nullif(trim(coalesce(p_recipient_phone,'')),''),nullif(trim(coalesce(p_recipient_operator,'')),''),
    trim(p_recipient_name),nullif(trim(coalesce(p_bank_name,'')),''),nullif(trim(coalesce(p_bank_iban,'')),''),
    'pending',p_owner_user_id)
  returning * into v_request;

  update public.mp_seller_payouts set saas_payout_request_id=v_request.id,updated_at=now() where id=v_payout.id;
  return jsonb_build_object('id',v_payout.id,'status',v_payout.status,'amount_minor',v_payout.amount_minor,
    'currency',v_payout.currency,'payout_request_id',v_request.id,'idempotent_replay',false);
end;
$function$;

revoke all on function public.mp_request_seller_payout(uuid,uuid,bigint,char,text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.mp_request_seller_payout(uuid,uuid,bigint,char,text,text,text,text,text,text,text) to service_role;

-- Marketplace settlement can be finalized by the trusted SaaS payout trigger or service role only.
create or replace function public.mp_finalize_seller_payout(p_payout_id uuid,p_actor_user_id uuid,p_provider_reference text)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_payout public.mp_seller_payouts;v_balance bigint;
begin
 if p_provider_reference is null or length(trim(p_provider_reference))<3 or length(p_provider_reference)>180 then raise exception 'marketplace_payout_reference_invalid';end if;
 select * into v_payout from public.mp_seller_payouts where id=p_payout_id for update;
 if not found then raise exception 'marketplace_payout_not_found';end if;
 if v_payout.status='paid' then return v_payout.payout_reference=p_provider_reference;end if;
 if v_payout.status not in ('approved','processing') then raise exception 'marketplace_payout_not_approved';end if;
 perform 1 from public.mp_seller_accounts where id=v_payout.seller_account_id for update;
 select coalesce(sum(case when le.direction='credit' then le.amount_minor else -le.amount_minor end),0)
 into v_balance
 from public.mp_ledger_entries le join public.mp_seller_orders so on so.id=le.seller_order_id
 where so.seller_account_id=v_payout.seller_account_id and so.currency=v_payout.currency
 and so.status='delivered' and le.account_kind='seller_payable';
 if v_payout.amount_minor>v_balance then raise exception 'marketplace_payout_balance_changed';end if;
 update public.mp_seller_payouts set status='paid',payout_reference=p_provider_reference,processed_by=p_actor_user_id,processed_at=now(),updated_at=now() where id=p_payout_id;
 insert into public.mp_ledger_entries(seller_order_id,account_kind,direction,amount_minor,currency,source_type,source_id,idempotency_key,metadata)
 values(null,'payout_clearing','credit',v_payout.amount_minor,v_payout.currency,'seller_payout',p_payout_id::text,'mp-payout:'||p_payout_id::text||':clearing',jsonb_build_object('seller_account_id',v_payout.seller_account_id,'provider_reference',p_provider_reference))
 on conflict(idempotency_key) do nothing;
 with balances as (
  select so.id seller_order_id,greatest(0,coalesce(sum(case when le.direction='credit' then le.amount_minor else -le.amount_minor end),0)) available
  from public.mp_seller_orders so left join public.mp_ledger_entries le on le.seller_order_id=so.id and le.account_kind='seller_payable'
  where so.seller_account_id=v_payout.seller_account_id and so.currency=v_payout.currency and so.status='delivered'
  group by so.id having coalesce(sum(case when le.direction='credit' then le.amount_minor else -le.amount_minor end),0)>0
 ), ordered as (
  select seller_order_id,available,sum(available) over(order by seller_order_id rows unbounded preceding) running_total from balances
 ), allocations as (
  select seller_order_id,least(available,greatest(0,v_payout.amount_minor-(running_total-available))) amount
  from ordered where running_total-available<v_payout.amount_minor
 )
 insert into public.mp_ledger_entries(seller_order_id,account_kind,direction,amount_minor,currency,source_type,source_id,idempotency_key,metadata)
 select seller_order_id,'seller_payable','debit',amount,v_payout.currency,'seller_payout',p_payout_id::text,
   'mp-payout:'||p_payout_id::text||':seller:'||seller_order_id::text,jsonb_build_object('provider_reference',p_provider_reference)
 from allocations where amount>0 on conflict(idempotency_key) do nothing;
 return true;
end;$$;
revoke all on function public.mp_finalize_seller_payout(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.mp_finalize_seller_payout(uuid,uuid,text) to service_role;

create or replace function public.mp_sync_saas_payout_status()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_payout public.mp_seller_payouts;
begin
 if new.status is not distinct from old.status then return new; end if;
 select * into v_payout from public.mp_seller_payouts where saas_payout_request_id=new.id for update;
 if not found then return new; end if;
 if new.status='completed' then
   update public.mp_seller_payouts set status='processing',updated_at=now()
   where id=v_payout.id and status in ('requested','approved','processing');
   perform public.mp_finalize_seller_payout(v_payout.id,null,new.reference);
 elsif new.status='rejected' then
   update public.mp_seller_payouts set status='rejected',failure_reason=left(coalesce(new.rejection_reason,'Demande rejetée'),500),processed_at=coalesce(new.processed_at,now()),updated_at=now()
   where id=v_payout.id and status in ('requested','approved','processing');
 elsif new.status in ('approved','processing') then
   update public.mp_seller_payouts set status=new.status,updated_at=now()
   where id=v_payout.id and status in ('requested','approved','processing');
 end if;
 return new;
end;$$;
revoke all on function public.mp_sync_saas_payout_status() from public,anon,authenticated;
drop trigger if exists mp_saas_payout_bridge on public.payout_requests;
create trigger mp_saas_payout_bridge after update of status on public.payout_requests
for each row execute function public.mp_sync_saas_payout_status();

-- Record Marketplace collections in the existing ElooGo payment transaction register.
create or replace function public.mp_record_saas_marketplace_collection()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_order public.mp_orders;v_seller_order public.mp_seller_orders;v_seller public.mp_seller_accounts;v_country char(2);
begin
 if new.account_kind<>'seller_payable' or new.direction<>'credit' or new.source_type<>'fedapay_payment' or new.seller_order_id is null then return new; end if;
 select * into v_seller_order from public.mp_seller_orders where id=new.seller_order_id;
 if not found then return new; end if;
 select * into v_seller from public.mp_seller_accounts where id=v_seller_order.seller_account_id;
 select * into v_order from public.mp_orders where id=v_seller_order.order_id;
 if v_seller.tenant_id is null then return new; end if;
 v_country:=coalesce(nullif(v_order.shipping_address->>'countryCode','')::char(2),v_seller.country_code);
 insert into public.payment_transactions(
   owner_type,tenant_id,purpose,provider_id,provider_reference,idempotency_key,
   payer_country,merchant_country,settlement_country,method_id,currency,amount,provider_fee,platform_fee,status,metadata
 ) values (
   'eloogo',v_seller.tenant_id,'merchant_order','fedapay',new.source_id,
   'mp-marketplace-seller-order:'||v_seller_order.id::text,
   v_country,v_seller.country_code,v_seller.country_code,null,v_seller_order.currency,
   v_seller_order.subtotal_minor+v_seller_order.shipping_minor,0,v_seller_order.commission_minor,'succeeded',
   jsonb_build_object('source','marketplace_v2','order_id',v_order.id,'seller_order_id',v_seller_order.id,
     'seller_account_id',v_seller.id,'collection_mode','platform_authorized','provider_fee_reported',false)
 ) on conflict(idempotency_key) do nothing;
 return new;
end;$$;
revoke all on function public.mp_record_saas_marketplace_collection() from public,anon,authenticated;
drop trigger if exists mp_record_saas_marketplace_collection on public.mp_ledger_entries;
create trigger mp_record_saas_marketplace_collection after insert on public.mp_ledger_entries
for each row execute function public.mp_record_saas_marketplace_collection();

commit;

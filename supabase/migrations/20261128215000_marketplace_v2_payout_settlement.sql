begin;
create or replace function public.mp_finalize_seller_payout(p_payout_id uuid,p_actor_user_id uuid,p_provider_reference text)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_payout public.mp_seller_payouts;v_balance bigint;
begin
 if auth.role()<>'service_role' then raise exception 'marketplace_service_role_required';end if;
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
 values(null,'payout_clearing','credit',v_payout.amount_minor,v_payout.currency,'seller_payout',p_payout_id::text,'mp-payout:'||p_payout_id::text||':clearing',jsonb_build_object('seller_account_id',v_payout.seller_account_id,'provider_reference',p_provider_reference));
 -- Allocate the payout debit against seller payable ledger balances, oldest delivered orders first.
 with balances as (
  select so.id seller_order_id,
   greatest(0,coalesce(sum(case when le.direction='credit' then le.amount_minor else -le.amount_minor end),0)) available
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
 select seller_order_id,'seller_payable','debit',amount,v_payout.currency,'seller_payout',p_payout_id::text,'mp-payout:'||p_payout_id::text||':seller:'||seller_order_id::text,jsonb_build_object('provider_reference',p_provider_reference)
 from allocations where amount>0 on conflict(idempotency_key) do nothing;
 return true;
end;$$;
revoke all on function public.mp_finalize_seller_payout(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.mp_finalize_seller_payout(uuid,uuid,text) to service_role;
commit;
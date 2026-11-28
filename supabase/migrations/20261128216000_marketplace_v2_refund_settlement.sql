begin;
alter table public.mp_refunds add column if not exists return_request_id uuid references public.mp_return_requests(id) on delete restrict;
alter table public.mp_refunds add column if not exists order_item_id uuid references public.mp_order_items(id) on delete restrict;
alter table public.mp_refunds add column if not exists commission_minor bigint not null default 0 check(commission_minor>=0);
alter table public.mp_refunds add column if not exists seller_net_minor bigint not null default 0 check(seller_net_minor>=0);
create unique index if not exists mp_refunds_return_request_unique on public.mp_refunds(return_request_id) where return_request_id is not null;

create or replace function public.mp_finalize_refund(p_refund_id uuid,p_actor_user_id uuid,p_provider_reference text)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_refund public.mp_refunds;v_order public.mp_orders;v_seller_order public.mp_seller_orders;v_total_refunded bigint;v_seller_refunded bigint;
begin
 if auth.role()<>'service_role' then raise exception 'marketplace_service_role_required';end if;
 if p_provider_reference is null or length(trim(p_provider_reference))<3 or length(p_provider_reference)>180 then raise exception 'marketplace_refund_reference_invalid';end if;
 select * into v_refund from public.mp_refunds where id=p_refund_id for update;
 if not found then raise exception 'marketplace_refund_not_found';end if;
 if v_refund.status='succeeded' then return v_refund.provider_reference=p_provider_reference;end if;
 if v_refund.status not in ('approved','processing') then raise exception 'marketplace_refund_not_approved';end if;
 select * into v_order from public.mp_orders where id=v_refund.order_id for update;
 select * into v_seller_order from public.mp_seller_orders where id=v_refund.seller_order_id for update;
 if not found or v_order.status in ('cancelled','pending_payment') then raise exception 'marketplace_order_not_refundable';end if;
 if v_refund.commission_minor+v_refund.seller_net_minor<>v_refund.amount_minor then raise exception 'marketplace_refund_split_invalid';end if;
 update public.mp_refunds set status='succeeded',provider_reference=p_provider_reference,updated_at=now() where id=p_refund_id;
 if v_refund.seller_net_minor>0 then
  insert into public.mp_ledger_entries(order_id,seller_order_id,account_kind,direction,amount_minor,currency,source_type,source_id,idempotency_key,metadata)
  values(v_order.id,v_seller_order.id,'seller_payable','debit',v_refund.seller_net_minor,v_refund.currency,'refund',p_provider_reference,'mp-refund:'||p_refund_id::text||':seller',jsonb_build_object('refund_id',p_refund_id,'actor_user_id',p_actor_user_id))
  on conflict(idempotency_key) do nothing;
 end if;
 if v_refund.commission_minor>0 then
  insert into public.mp_ledger_entries(order_id,seller_order_id,account_kind,direction,amount_minor,currency,source_type,source_id,idempotency_key,metadata)
  values(v_order.id,v_seller_order.id,'platform_commission','debit',v_refund.commission_minor,v_refund.currency,'refund',p_provider_reference,'mp-refund:'||p_refund_id::text||':commission',jsonb_build_object('refund_id',p_refund_id,'actor_user_id',p_actor_user_id))
  on conflict(idempotency_key) do nothing;
 end if;
 insert into public.mp_ledger_entries(order_id,seller_order_id,account_kind,direction,amount_minor,currency,source_type,source_id,idempotency_key,metadata)
 values(v_order.id,v_seller_order.id,'buyer_payment','credit',v_refund.amount_minor,v_refund.currency,'refund',p_provider_reference,'mp-refund:'||p_refund_id::text||':buyer',jsonb_build_object('refund_id',p_refund_id,'actor_user_id',p_actor_user_id))
 on conflict(idempotency_key) do nothing;
 if v_refund.return_request_id is not null then update public.mp_return_requests set status='refunded',updated_at=now() where id=v_refund.return_request_id;end if;
 select coalesce(sum(amount_minor),0) into v_total_refunded from public.mp_refunds where order_id=v_order.id and status='succeeded';
 if v_total_refunded>=v_order.grand_total_minor then update public.mp_orders set status='refunded',updated_at=now() where id=v_order.id;
 else update public.mp_orders set status='partially_refunded',updated_at=now() where id=v_order.id;end if;
 select coalesce(sum(amount_minor),0) into v_seller_refunded from public.mp_refunds where seller_order_id=v_seller_order.id and status='succeeded';
 if v_seller_refunded>=v_seller_order.subtotal_minor then update public.mp_seller_orders set status='refunded',updated_at=now() where id=v_seller_order.id;
 else update public.mp_seller_orders set status='partially_refunded',updated_at=now() where id=v_seller_order.id;end if;
 return true;
end;$$;
revoke all on function public.mp_finalize_refund(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.mp_finalize_refund(uuid,uuid,text) to service_role;
commit;
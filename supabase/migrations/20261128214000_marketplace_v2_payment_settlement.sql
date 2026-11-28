-- Finalize a signed Marketplace payment and post its balanced ledger atomically.
begin;
create or replace function public.mp_finalize_fedapay_payment(
 p_order_id uuid,p_payment_attempt_id uuid,p_provider_reference text,p_amount_minor bigint,p_currency char(3),p_event_id text
) returns boolean
language plpgsql security definer set search_path=pg_catalog,public as $mp$
declare v_order public.mp_orders;v_attempt public.mp_payment_attempts;v_seller_order public.mp_seller_orders;
begin
 if auth.role()<>'service_role' then raise exception 'marketplace_service_role_required';end if;
 select * into v_order from public.mp_orders where id=p_order_id for update;
 if not found then raise exception 'marketplace_order_not_found';end if;
 select * into v_attempt from public.mp_payment_attempts where id=p_payment_attempt_id and order_id=p_order_id for update;
 if not found then raise exception 'marketplace_payment_attempt_not_found';end if;
 if v_attempt.provider<>'fedapay' or v_attempt.provider_reference is distinct from p_provider_reference then raise exception 'marketplace_payment_reference_mismatch';end if;
 if v_order.currency<>p_currency or v_attempt.currency<>p_currency or v_order.grand_total_minor<>p_amount_minor or v_attempt.amount_minor<>p_amount_minor then raise exception 'marketplace_payment_amount_mismatch';end if;
 if v_order.status in ('cancelled','refunded','disputed') then raise exception 'marketplace_order_not_payable';end if;
 if v_attempt.status='succeeded' then return true;end if;
 if v_attempt.status not in ('created','pending') then raise exception 'marketplace_payment_attempt_not_pending';end if;
 update public.mp_payment_attempts set status='succeeded',verified_at=now(),provider_payload=provider_payload||jsonb_build_object('approved_event_id',p_event_id),updated_at=now() where id=v_attempt.id;
 update public.mp_orders set status='paid',updated_at=now() where id=v_order.id;
 update public.mp_seller_orders set status='paid',updated_at=now() where order_id=v_order.id and status='pending_payment';
 insert into public.mp_ledger_entries(order_id,account_kind,direction,amount_minor,currency,source_type,source_id,idempotency_key,metadata)
 values(v_order.id,'buyer_payment','debit',v_order.grand_total_minor,v_order.currency,'fedapay_payment',p_provider_reference,'mp-payment:'||v_attempt.id::text||':buyer',jsonb_build_object('event_id',p_event_id))
 on conflict(idempotency_key) do nothing;
 for v_seller_order in select * from public.mp_seller_orders where order_id=v_order.id
 loop
  if v_seller_order.commission_minor>0 then
   insert into public.mp_ledger_entries(order_id,seller_order_id,account_kind,direction,amount_minor,currency,source_type,source_id,idempotency_key,metadata)
   values(v_order.id,v_seller_order.id,'platform_commission','credit',v_seller_order.commission_minor,v_order.currency,'fedapay_payment',p_provider_reference,'mp-payment:'||v_attempt.id::text||':commission:'||v_seller_order.id::text,jsonb_build_object('event_id',p_event_id))
   on conflict(idempotency_key) do nothing;
  end if;
  if v_seller_order.seller_net_minor>0 then
   insert into public.mp_ledger_entries(order_id,seller_order_id,account_kind,direction,amount_minor,currency,source_type,source_id,idempotency_key,metadata)
   values(v_order.id,v_seller_order.id,'seller_payable','credit',v_seller_order.seller_net_minor,v_order.currency,'fedapay_payment',p_provider_reference,'mp-payment:'||v_attempt.id::text||':seller:'||v_seller_order.id::text,jsonb_build_object('event_id',p_event_id))
   on conflict(idempotency_key) do nothing;
  end if;
 end loop;
 insert into public.mp_order_receipts(order_id,receipt_number,amount_minor,currency,receipt_data)
 values(v_order.id,'EGR-'||to_char(now(),'YYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10)),v_order.grand_total_minor,v_order.currency,
  jsonb_build_object('order_number',v_order.order_number,'buyer_email',v_order.buyer_email,'shipping_address',v_order.shipping_address,
   'subtotal_minor',v_order.subtotal_minor,'shipping_total_minor',v_order.shipping_total_minor,'tax_total_minor',v_order.tax_total_minor,
   'discount_total_minor',v_order.discount_total_minor,'grand_total_minor',v_order.grand_total_minor,'currency',v_order.currency,
   'issued_at',now(),'items',(select coalesce(jsonb_agg(jsonb_build_object('store_name',st.name,'title',oi.product_title_snapshot,'sku',oi.sku_snapshot,'quantity',oi.quantity,'unit_price_minor',oi.unit_price_minor,'line_total_minor',oi.line_total_minor,'commission_rate_bps',oi.commission_rate_bps,'commission_minor',oi.commission_minor,'seller_net_minor',oi.seller_net_minor) order by oi.created_at), '[]'::jsonb)
    from public.mp_order_items oi join public.mp_seller_orders so on so.id=oi.seller_order_id join public.mp_stores st on st.id=so.store_id where so.order_id=v_order.id)))
 on conflict(order_id) do nothing;
 return true;
end;$mp$;
revoke all on function public.mp_finalize_fedapay_payment(uuid,uuid,text,bigint,char,text) from public,anon,authenticated;
grant execute on function public.mp_finalize_fedapay_payment(uuid,uuid,text,bigint,char,text) to service_role;
commit;

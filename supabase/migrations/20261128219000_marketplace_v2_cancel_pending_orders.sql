begin;
create or replace function public.mp_cancel_pending_order(p_order_id uuid,p_payment_attempt_id uuid,p_provider_reference text,p_reason text)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $mp$
declare v_order public.mp_orders;v_attempt public.mp_payment_attempts;
begin
 if auth.role()<>'service_role' then raise exception 'marketplace_service_role_required';end if;
 select * into v_order from public.mp_orders where id=p_order_id for update;
 if not found then raise exception 'marketplace_order_not_found';end if;
 if v_order.status='cancelled' then return true;end if;
 if v_order.status<>'pending_payment' then raise exception 'marketplace_order_not_pending';end if;
 select * into v_attempt from public.mp_payment_attempts where id=p_payment_attempt_id and order_id=p_order_id for update;
 if not found or v_attempt.provider<>'fedapay' or v_attempt.provider_reference is distinct from p_provider_reference then raise exception 'marketplace_payment_reference_mismatch';end if;
 if v_attempt.status not in ('created','pending','failed','cancelled') then raise exception 'marketplace_payment_not_cancellable';end if;
 update public.mp_inventory i set quantity_available=i.quantity_available+oi.quantity,updated_at=now()
 from public.mp_order_items oi join public.mp_seller_orders so on so.id=oi.seller_order_id
 where so.order_id=v_order.id and oi.variant_id=i.variant_id;
 update public.mp_payment_attempts set status='cancelled',provider_payload=provider_payload||jsonb_build_object('cancel_reason',left(coalesce(p_reason,'payment cancelled'),300)),updated_at=now() where id=v_attempt.id;
 update public.mp_orders set status='cancelled',updated_at=now() where id=v_order.id;
 update public.mp_seller_orders set status='cancelled',updated_at=now() where order_id=v_order.id and status='pending_payment';
 update public.mp_shipments set status='failed',updated_at=now() where seller_order_id in(select id from public.mp_seller_orders where order_id=v_order.id) and status='pending';
 return true;
end;$mp$;
revoke all on function public.mp_cancel_pending_order(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.mp_cancel_pending_order(uuid,uuid,text,text) to service_role;
commit;
begin;
create or replace function public.mp_notify_seller_order_status()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare
 v_seller public.mp_seller_accounts;
 v_order public.mp_orders;
 v_title text;
 v_body text;
 v_event text;
 v_member record;
begin
 if tg_op='INSERT' then return new; end if;
 if new.status is not distinct from old.status then return new; end if;
 select * into v_seller from public.mp_seller_accounts where id=new.seller_account_id;
 if not found or v_seller.tenant_id is null then return new; end if;
 select * into v_order from public.mp_orders where id=new.order_id;
 if not found then return new; end if;

 v_event:='marketplace.order.'||new.status;
 v_title:=case new.status
   when 'paid' then 'Nouvelle commande Marketplace'
   when 'confirmed' then 'Commande confirmée par le vendeur'
   when 'preparing' then 'Commande en préparation'
   when 'shipped' then 'Commande expédiée'
   when 'in_transit' then 'Commande en transit'
   when 'delivered' then 'Commande livrée'
   when 'cancelled' then 'Commande annulée'
   when 'partially_refunded' then 'Remboursement partiel Marketplace'
   when 'refunded' then 'Commande remboursée'
   else 'Mise à jour de commande Marketplace'
 end;
 v_body:=left('Commande '||v_order.order_number||' · '||
   to_char(new.subtotal_minor+new.shipping_minor,'FM999G999G999G990')||' '||new.currency||' · '||new.status,400);

 for v_member in
   select tm.user_id from public.tenant_members tm
   where tm.tenant_id=v_seller.tenant_id and tm.role in ('owner','admin','manager','director')
     and coalesce((select np.in_app_enabled from public.notification_preferences np where np.user_id=tm.user_id and np.tenant_id=tm.tenant_id),true)
 loop
   if not exists(
     select 1 from public.notifications n where n.tenant_id=v_seller.tenant_id and n.user_id=v_member.user_id
       and n.event_key=v_event and n.entity_type='marketplace_seller_order' and n.entity_id=new.id
       and n.created_at>now()-interval '10 seconds'
   ) then
     insert into public.notifications(tenant_id,user_id,event_key,title,body,action_url,entity_type,entity_id)
     values(v_seller.tenant_id,v_member.user_id,left(v_event,120),left(v_title,140),v_body,
       '/marketplace/seller','marketplace_seller_order',new.id);
   end if;
 end loop;

 if new.status='paid' then
   perform public.notify_platform_admins('marketplace.order.paid','Nouvelle commande Marketplace',
     left(v_seller.display_name||' · '||v_order.order_number||' · '||v_body,400));
 end if;
 return new;
end;$$;
revoke all on function public.mp_notify_seller_order_status() from public,anon,authenticated;
drop trigger if exists mp_seller_order_notifications on public.mp_seller_orders;
create trigger mp_seller_order_notifications after update of status on public.mp_seller_orders
for each row execute function public.mp_notify_seller_order_status();
commit;
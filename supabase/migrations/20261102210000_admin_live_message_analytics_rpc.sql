create or replace function public.admin_live_message_analytics()
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_result jsonb;
begin
 if auth.uid() is null or not public.has_role(auth.uid(),'admin') then raise exception 'forbidden' using errcode='42501'; end if;
 select jsonb_build_object(
  'totalTenants',(select count(*) from public.tenants t where t.sector='live_chat'),
  'paidAmount',coalesce((select sum(p.total_fcfa) from public.tenant_live_message_purchases p join public.tenants t on t.id=p.tenant_id where t.sector='live_chat' and p.status='paid'),0),
  'paidCredits',coalesce((select sum(p.message_quantity) from public.tenant_live_message_purchases p join public.tenants t on t.id=p.tenant_id where t.sector='live_chat' and p.status='paid'),0),
  'pending',(select count(*) from public.tenant_live_message_purchases p join public.tenants t on t.id=p.tenant_id where t.sector='live_chat' and p.status='pending'),
  'failed',(select count(*) from public.tenant_live_message_purchases p join public.tenants t on t.id=p.tenant_id where t.sector='live_chat' and p.status='failed'),
  'remainingCredits',coalesce((select sum(w.paid_message_balance) from public.tenant_live_message_wallets w join public.tenants t on t.id=w.tenant_id where t.sector='live_chat'),0),
  'freeSent',coalesce((select sum(w.free_sent_used) from public.tenant_live_message_wallets w join public.tenants t on t.id=w.tenant_id where t.sector='live_chat'),0),
  'freeReceived',coalesce((select sum(w.free_received_used) from public.tenant_live_message_wallets w join public.tenants t on t.id=w.tenant_id where t.sector='live_chat'),0),
  'customerChats',(select count(*) from public.tenant_conversations c join public.tenants t on t.id=c.tenant_id where t.sector='live_chat' and c.type='customer_chat'),
  'customerEmails',(select count(*) from public.tenant_customer_email_conversations c join public.tenants t on t.id=c.tenant_id where t.sector='live_chat'),
  'tenants',coalesce((select jsonb_agg(jsonb_build_object(
   'id',t.id,'name',t.name,'slug',t.slug,'created_at',t.created_at,'plan_code',t.plan_code,
   'wallet',case when w.tenant_id is null then null else jsonb_build_object('paid_message_balance',w.paid_message_balance,'free_sent_used',w.free_sent_used,'free_received_used',w.free_received_used) end,
   'subscription',case when s.tenant_id is null then null else jsonb_build_object('status',s.status,'plan_code',s.plan_code) end,
   'purchases',coalesce(pa.items,'[]'::jsonb)
  ) order by t.created_at desc) from public.tenants t
  left join public.tenant_live_message_wallets w on w.tenant_id=t.id
  left join lateral (select ss.tenant_id,ss.status,ss.plan_code from public.subscriptions ss where ss.tenant_id=t.id order by ss.created_at desc limit 1) s on true
  left join lateral (select jsonb_agg(jsonb_build_object('message_quantity',p.message_quantity,'total_fcfa',p.total_fcfa,'status',p.status)) as items from public.tenant_live_message_purchases p where p.tenant_id=t.id) pa on true
  where t.sector='live_chat'),'[]'::jsonb)
 ) into v_result;
 return v_result;
end; $$;
revoke all on function public.admin_live_message_analytics() from public;
grant execute on function public.admin_live_message_analytics() to authenticated;
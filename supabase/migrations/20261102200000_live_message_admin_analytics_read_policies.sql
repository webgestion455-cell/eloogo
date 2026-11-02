drop policy if exists tenant_live_message_wallets_platform_admin_read on public.tenant_live_message_wallets;
create policy tenant_live_message_wallets_platform_admin_read on public.tenant_live_message_wallets
for select to authenticated using (public.has_role(auth.uid(), 'admin'));
drop policy if exists tenant_live_message_purchases_platform_admin_read on public.tenant_live_message_purchases;
create policy tenant_live_message_purchases_platform_admin_read on public.tenant_live_message_purchases
for select to authenticated using (public.has_role(auth.uid(), 'admin'));
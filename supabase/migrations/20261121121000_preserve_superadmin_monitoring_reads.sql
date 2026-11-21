-- Platform administrators still need the read-only operational datasets used
-- by the superadmin monitoring dashboard. has_role() enforces the platform
-- administrator's AAL2 requirement before these rows are visible.
drop policy if exists "orders read permission" on public.orders;
create policy "orders read permission"
  on public.orders for select to authenticated
  using (
    public.has_role(auth.uid(), 'admin')
    or public.has_tenant_permission(tenant_id, 'orders.view')
  );

drop policy if exists "domains read permission" on public.domains;
create policy "domains read permission"
  on public.domains for select to authenticated
  using (
    public.has_role(auth.uid(), 'admin')
    or public.has_tenant_permission(tenant_id, 'settings.manage')
  );

drop policy if exists "subscriptions read permission" on public.subscriptions;
create policy "subscriptions read permission"
  on public.subscriptions for select to authenticated
  using (
    public.has_role(auth.uid(), 'admin')
    or public.has_tenant_permission(tenant_id, 'billing.manage')
  );

-- Allow a tenant's own members to read the tenant shell/status even when the
-- tenant is suspended or deletion_pending. Operational tables continue to use
-- is_tenant_member(), which still requires status='active'.
create or replace function public.can_read_tenant_shell(_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select auth.uid() is not null and exists (
    select 1
      from public.tenant_members m
      join public.tenants t on t.id = m.tenant_id
     where m.tenant_id = _tenant
       and m.user_id = auth.uid()
       and (
         not (
           m.role in ('owner', 'admin')
           or exists (
             select 1
               from public.role_permissions rp
              where rp.sector = t.sector
                and rp.role = m.role
                and rp.permission in ('settings.manage', 'team.manage', 'school.manage')
           )
         )
         or exists (
           select 1
             from public.tenant_admin_mfa_sessions s
            where s.tenant_id = m.tenant_id
              and s.user_id = m.user_id
              and s.session_id::text = coalesce(auth.jwt() ->> 'session_id', '')
              and s.expires_at > now()
         )
       )
  );
$$;

revoke all on function public.can_read_tenant_shell(uuid) from public, anon;
grant execute on function public.can_read_tenant_shell(uuid) to authenticated;

drop policy if exists "members read tenant" on public.tenants;
create policy "members read tenant"
  on public.tenants
  for select
  to authenticated
  using (public.can_read_tenant_shell(id));

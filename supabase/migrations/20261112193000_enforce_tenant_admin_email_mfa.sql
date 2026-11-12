-- Enforce the email verification recorded for this exact tenant + authenticated session.
create or replace function public.is_tenant_member(_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.tenant_members m
    join public.tenants t on t.id = m.tenant_id
    where m.tenant_id = _tenant
      and m.user_id = auth.uid()
      and (
        not (
          m.role = 'owner'
          or exists (
            select 1 from public.role_permissions rp
            where rp.sector = t.sector and rp.role = m.role
              and rp.permission in ('settings.manage', 'team.manage')
          )
        )
        or exists (
          select 1 from public.tenant_admin_mfa_sessions s
          where s.tenant_id = m.tenant_id
            and s.user_id = m.user_id
            and s.session_id::text = coalesce(auth.jwt() ->> 'session_id', '')
            and s.expires_at > now()
        )
      )
  );
$$;

create or replace function public.has_tenant_permission(_tenant uuid, _perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.tenant_members m
    join public.tenants t on t.id = m.tenant_id
    where m.tenant_id = _tenant
      and m.user_id = auth.uid()
      and (m.role = 'owner' or exists (
        select 1 from public.role_permissions rp
        where rp.sector = t.sector and rp.role = m.role and rp.permission = _perm
      ))
      and (
        not (
          m.role = 'owner'
          or exists (
            select 1 from public.role_permissions rp
            where rp.sector = t.sector and rp.role = m.role
              and rp.permission in ('settings.manage', 'team.manage')
          )
        )
        or exists (
          select 1 from public.tenant_admin_mfa_sessions s
          where s.tenant_id = m.tenant_id
            and s.user_id = m.user_id
            and s.session_id::text = coalesce(auth.jwt() ->> 'session_id', '')
            and s.expires_at > now()
        )
      )
  );
$$;

-- These policies previously checked membership directly and must share the same MFA gate.
drop policy if exists tenant_live_message_wallets_member_read on public.tenant_live_message_wallets;
create policy tenant_live_message_wallets_member_read on public.tenant_live_message_wallets
  for select to authenticated using (public.is_tenant_member(tenant_id));

drop policy if exists tenant_live_message_purchases_member_read on public.tenant_live_message_purchases;
create policy tenant_live_message_purchases_member_read on public.tenant_live_message_purchases
  for select to authenticated using (public.is_tenant_member(tenant_id));

drop policy if exists notifications_read_self on public.notifications;
create policy notifications_read_self on public.notifications
  for select to authenticated using (user_id = auth.uid() and public.is_tenant_member(tenant_id));

drop policy if exists notification_preferences_self on public.notification_preferences;
create policy notification_preferences_self on public.notification_preferences
  for all to authenticated
  using (user_id = auth.uid() and public.is_tenant_member(tenant_id))
  with check (user_id = auth.uid() and public.is_tenant_member(tenant_id));

drop policy if exists push_subscriptions_self on public.push_subscriptions;
create policy push_subscriptions_self on public.push_subscriptions
  for all to authenticated
  using (user_id = auth.uid() and public.is_tenant_member(tenant_id))
  with check (user_id = auth.uid() and public.is_tenant_member(tenant_id));

drop policy if exists expo_push_subscriptions_self on public.expo_push_subscriptions;
create policy expo_push_subscriptions_self on public.expo_push_subscriptions
  for all to authenticated
  using (user_id = auth.uid() and public.is_tenant_member(tenant_id))
  with check (user_id = auth.uid() and public.is_tenant_member(tenant_id));

create or replace function public.is_tenant_member(_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path=public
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
              and rp.permission in ('settings.manage', 'team.manage', 'school.manage')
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
set search_path=public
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
              and rp.permission in ('settings.manage', 'team.manage', 'school.manage')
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

-- Tenant creation is allowed for first-time users, platform admins, and existing workspace owners/admins only.
create or replace function public.guard_tenant_creation_membership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    return new;
  end if;

  if new.created_by is distinct from v_user then
    raise exception 'tenant_creation_forbidden' using errcode = '42501';
  end if;

  if exists (select 1 from public.tenant_members tm where tm.user_id = v_user)
     and not coalesce(public.has_role(v_user, 'admin'), false)
     and not exists (
       select 1 from public.tenant_members tm
       where tm.user_id = v_user and tm.role in ('owner', 'admin')
     ) then
    raise exception 'tenant_creation_restricted' using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_tenant_creation_membership() from public, anon, authenticated;

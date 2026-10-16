-- Security Sentinel: prevent reassignment of tenant membership identity.
-- Identity changes must be represented as a delete + a new membership row.
-- This invariant applies to client sessions and privileged server-side callers.
create or replace function public.prevent_tenant_member_identity_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
begin
  if new.tenant_id is distinct from old.tenant_id
     or new.user_id is distinct from old.user_id then
    raise exception 'Changing tenant member identity is not permitted'
      using errcode = '42501';
  end if;
  return new;
end;
$function$;

revoke all on function public.prevent_tenant_member_identity_change() from public, anon, authenticated;

drop trigger if exists prevent_tenant_member_identity_change on public.tenant_members;
create trigger prevent_tenant_member_identity_change
before update on public.tenant_members
for each row
execute function public.prevent_tenant_member_identity_change();

comment on function public.prevent_tenant_member_identity_change() is
  'Security Sentinel: blocks tenant/user reassignment of membership rows.';

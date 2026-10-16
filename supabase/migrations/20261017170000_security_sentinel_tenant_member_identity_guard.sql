-- Security Sentinel: prevent reassignment of tenant membership identity.
create or replace function public.prevent_tenant_member_identity_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
begin
  if auth.uid() is not null and (new.tenant_id is distinct from old.tenant_id or new.user_id is distinct from old.user_id) then
    raise exception 'Changing tenant member identity is not permitted' using errcode = '42501';
  end if;
  return new;
end;
$function$;

drop trigger if exists prevent_tenant_member_identity_change on public.tenant_members;
create trigger prevent_tenant_member_identity_change before update on public.tenant_members for each row execute function public.prevent_tenant_member_identity_change();

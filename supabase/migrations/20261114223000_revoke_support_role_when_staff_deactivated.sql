create or replace function public.unassign_support_cases_for_inactive_staff()
returns trigger language plpgsql security definer
set search_path=pg_catalog,public
as $$
begin
 if old.active=true and new.active=false then
  update public.eloogo_support_conversations set assigned_to=null,updated_at=now() where assigned_to=new.user_id;
  delete from public.user_roles where user_id=new.user_id and role='support'::public.app_role;
 end if;
 return new;
end;$$;
revoke all on function public.unassign_support_cases_for_inactive_staff() from public,anon,authenticated;

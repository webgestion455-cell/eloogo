-- Keep assignment validation strict without blocking status changes on legacy cases,
-- and automatically return cases to the team queue when an agent is deactivated.
create or replace function public.audit_eloogo_support_assignment()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, auth
as $function$
begin
  if new.assigned_to is not null
     and (tg_op = 'INSERT' or old.assigned_to is distinct from new.assigned_to)
     and not (
       public.has_role(new.assigned_to, 'admin'::public.app_role)
       or exists (
         select 1 from public.platform_staff ps
         where ps.user_id = new.assigned_to and ps.active = true
           and ('support.manage' = any(ps.permissions)
             or 'support' = any(ps.departments) or 'product' = any(ps.departments))
       )
     ) then
    raise exception 'assignee_must_be_active_support_staff' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' then
    if new.assigned_to is not null then
      insert into public.eloogo_support_assignment_events
        (conversation_id,tenant_id,actor_id,new_assignee,new_status,event_type)
      values (new.id,new.tenant_id,auth.uid(),new.assigned_to,new.status,'assigned');
    end if;
  elsif old.assigned_to is distinct from new.assigned_to then
    insert into public.eloogo_support_assignment_events
      (conversation_id,tenant_id,actor_id,previous_assignee,new_assignee,previous_status,new_status,event_type)
    values (new.id,new.tenant_id,auth.uid(),old.assigned_to,new.assigned_to,old.status,new.status,
      case when new.assigned_to is null then 'unassigned' else 'assigned' end);
  elsif old.status is distinct from new.status then
    insert into public.eloogo_support_assignment_events
      (conversation_id,tenant_id,actor_id,previous_assignee,new_assignee,previous_status,new_status,event_type)
    values (new.id,new.tenant_id,auth.uid(),old.assigned_to,new.assigned_to,old.status,new.status,'status_changed');
  end if;
  return new;
end;
$function$;

create or replace function public.unassign_support_cases_for_inactive_staff()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public
as $function$
begin
  if old.active = true and new.active = false then
    update public.eloogo_support_conversations
       set assigned_to = null, updated_at = now()
     where assigned_to = new.user_id;
  end if;
  return new;
end;
$function$;
revoke all on function public.unassign_support_cases_for_inactive_staff() from public, anon, authenticated;
drop trigger if exists unassign_support_cases_when_staff_deactivated on public.platform_staff;
create trigger unassign_support_cases_when_staff_deactivated
after update of active on public.platform_staff
for each row execute function public.unassign_support_cases_for_inactive_staff();

create or replace function public.assign_eloogo_public_support_conversation(
  p_conversation_id uuid,p_assignee uuid default null,p_department text default null
) returns boolean language plpgsql security definer
set search_path=pg_catalog,public,auth
as $function$
declare v_actor uuid:=auth.uid(); v_current uuid;
begin
  if v_actor is null or not public.claim_platform_support() then raise exception 'support_access_required' using errcode='42501'; end if;
  select assigned_to into v_current from public.eloogo_public_support_conversations where id=p_conversation_id and status<>'resolved' for update;
  if not found then return false; end if;
  if v_current is not null and v_current<>v_actor and not public.has_role(v_actor,'admin'::public.app_role) then
    raise exception 'conversation_owned_by_another_agent' using errcode='42501';
  end if;
  if p_assignee is not null and not (public.has_role(p_assignee,'admin'::public.app_role) or exists(
    select 1 from public.platform_staff ps where ps.user_id=p_assignee and ps.active
      and ('support.manage'=any(ps.permissions) or 'support'=any(ps.departments))
  )) then raise exception 'assignee_must_be_active_support_staff' using errcode='23514'; end if;
  update public.eloogo_public_support_conversations set assigned_to=coalesce(p_assignee,assigned_to),
    assigned_department=coalesce(nullif(left(btrim(coalesce(p_department,'')),80),''),assigned_department),
    claimed_at=coalesce(claimed_at,now()),status=case when status='open' then 'in_progress' else status end,updated_at=now()
    where id=p_conversation_id;
  if p_assignee is not null and p_assignee<>v_actor then
    insert into public.platform_notifications(user_id,event_key,title,body,action_url)
    values(p_assignee,'platform.public.assigned','Nouvelle conversation attribuée','Une conversation visiteur vous a été attribuée','/admin?conversation='||p_conversation_id::text);
  end if;
  return true;
end;
$function$;
revoke all on function public.assign_eloogo_public_support_conversation(uuid,uuid,text) from public,anon;
grant execute on function public.assign_eloogo_public_support_conversation(uuid,uuid,text) to authenticated;
drop policy if exists "platform support replies to public support messages" on public.eloogo_public_support_messages;
create policy "assigned platform support agent replies to public support messages"
on public.eloogo_public_support_messages for insert to authenticated
with check(sender_type='eloogo' and sender_id=auth.uid() and public.claim_platform_support()
and exists(select 1 from public.eloogo_public_support_conversations c where c.id=eloogo_public_support_messages.conversation_id and c.assigned_to=auth.uid() and c.status<>'resolved'));
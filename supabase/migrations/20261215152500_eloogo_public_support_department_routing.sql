create or replace function public.claim_eloogo_public_support_conversation(
 p_conversation_id uuid,p_department text default null
) returns table(claimed boolean,current_assignee uuid,current_department text)
language plpgsql security definer set search_path=pg_catalog,public,auth
as $function$
declare v_user uuid:=auth.uid(); v_id uuid; v_department text;
begin
 if v_user is null or not public.claim_platform_support() then raise exception 'support_access_required' using errcode='42501'; end if;
 select c.assigned_department into v_department from public.eloogo_public_support_conversations c
  where c.id=p_conversation_id and c.status<>'resolved' and c.assigned_to is null;
 if not found then return query select false,c.assigned_to,c.assigned_department from public.eloogo_public_support_conversations c where c.id=p_conversation_id; return; end if;
 v_department:=coalesce(nullif(left(btrim(coalesce(p_department,'')),80),''),v_department,'support');
 if not (public.has_role(v_user,'admin'::public.app_role) or exists(select 1 from public.platform_staff ps where ps.user_id=v_user and ps.active and ('support.manage'=any(ps.permissions) or v_department=any(ps.departments)))) then raise exception 'support_department_access_required' using errcode='42501'; end if;
 update public.eloogo_public_support_conversations c set assigned_to=v_user,assigned_department=v_department,claimed_at=now(),status='in_progress',updated_at=now()
 where c.id=p_conversation_id and c.status<>'resolved' and c.assigned_to is null returning c.id into v_id;
 if v_id is null then return query select false,c.assigned_to,c.assigned_department from public.eloogo_public_support_conversations c where c.id=p_conversation_id; return; end if;
 insert into public.eloogo_public_support_messages(conversation_id,sender_type,sender_id,body) values(v_id,'eloogo',v_user,'Bonjour, je rejoins votre conversation et prends personnellement en charge votre demande.');
 return query select true,v_user,v_department;
end;
$function$;
revoke all on function public.claim_eloogo_public_support_conversation(uuid,text) from public,anon;
grant execute on function public.claim_eloogo_public_support_conversation(uuid,text) to authenticated;
create or replace function public.assign_eloogo_public_support_conversation(
 p_conversation_id uuid,p_assignee uuid default null,p_department text default null
) returns boolean language plpgsql security definer set search_path=pg_catalog,public,auth
as $function$
declare v_actor uuid:=auth.uid(); v_current uuid; v_department text; v_visitor text; v_recipient record;
begin
 if v_actor is null or not (public.has_role(v_actor,'admin'::public.app_role) or exists(select 1 from public.platform_staff ps where ps.user_id=v_actor and ps.active and ('support.manage'=any(ps.permissions) or 'support'=any(ps.departments)))) then raise exception 'support_access_required' using errcode='42501'; end if;
 select assigned_to,visitor_name into v_current,v_visitor from public.eloogo_public_support_conversations where id=p_conversation_id and status<>'resolved' for update;
 if not found then return false; end if;
 if v_current is not null and v_current<>v_actor and not public.has_role(v_actor,'admin'::public.app_role) then raise exception 'conversation_owned_by_another_agent' using errcode='42501'; end if;
 if v_current is null and p_assignee is not null and not public.has_role(v_actor,'admin'::public.app_role) then raise exception 'claim_conversation_before_reassignment' using errcode='42501'; end if;
 v_department:=coalesce(nullif(left(btrim(coalesce(p_department,'')),80),''),'support');
 if p_assignee is not null and not (public.has_role(p_assignee,'admin'::public.app_role) or exists(select 1 from public.platform_staff ps where ps.user_id=p_assignee and ps.active and ('support.manage'=any(ps.permissions) or v_department=any(ps.departments)))) then raise exception 'assignee_must_be_active_in_department' using errcode='23514'; end if;
 if p_assignee is null then
  update public.eloogo_public_support_conversations set assigned_to=null,assigned_department=v_department,claimed_at=null,status='open',updated_at=now() where id=p_conversation_id;
  for v_recipient in select distinct recipients.user_id from (
   select ur.user_id from public.user_roles ur where ur.role::text='admin'
   union select ps.user_id from public.platform_staff ps where ps.active and ('support.manage'=any(ps.permissions) or v_department=any(ps.departments))
  ) recipients where recipients.user_id<>v_actor
  loop insert into public.platform_notifications(user_id,event_key,title,body,action_url)
   values(v_recipient.user_id,'platform.public.department_assigned','Nouvelle conversation à traiter',left(coalesce(v_visitor,'Visiteur')||' · Nouvelle demande dans le département '||v_department||'.',400),'/admin?conversation='||p_conversation_id::text);
  end loop;
 else
  update public.eloogo_public_support_conversations set assigned_to=p_assignee,assigned_department=v_department,claimed_at=now(),status='in_progress',updated_at=now() where id=p_conversation_id;
  if p_assignee<>v_actor then insert into public.platform_notifications(user_id,event_key,title,body,action_url)
   values(p_assignee,'platform.public.assigned','Nouvelle conversation attribuée',left(coalesce(v_visitor,'Visiteur')||' · Une conversation vous a été attribuée.',400),'/admin?conversation='||p_conversation_id::text); end if;
 end if;
 return true;
end;
$function$;
revoke all on function public.assign_eloogo_public_support_conversation(uuid,uuid,text) from public,anon;
grant execute on function public.assign_eloogo_public_support_conversation(uuid,uuid,text) to authenticated;
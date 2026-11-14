create or replace function public.dispatch_eloogo_support_sla_escalations()
returns integer language plpgsql security definer
set search_path=pg_catalog,public,auth
as $$
declare c record; metric_name text; due timestamptz; lvl smallint; inserted_id uuid; count_sent integer:=0; title_text text; body_text text; recipient record; level_two_due timestamptz;
begin
 for c in
  select id,subject,assigned_to,status,first_response_at,first_response_due_at,resolution_due_at
  from public.eloogo_support_conversations
  where status<>'resolved' and ((first_response_at is null and first_response_due_at<now()) or resolution_due_at<now())
  order by coalesce(first_response_due_at,resolution_due_at) limit 500
 loop
  for metric_name,due in
   select 'first_response',c.first_response_due_at where c.first_response_at is null and c.first_response_due_at<now()
   union all select 'resolution',c.resolution_due_at where c.resolution_due_at<now()
  loop
   level_two_due:=public.support_add_business_minutes(due,case when metric_name='first_response' then 120 else 240 end);
   for lvl in 1..2 loop
    if (lvl=1 and now()<due) or (lvl=2 and now()<level_two_due) then continue;end if;
    inserted_id:=null;
    insert into public.eloogo_support_sla_escalations(conversation_id,metric,level,due_at)
    values(c.id,metric_name,lvl,due)
    on conflict(conversation_id,metric,level) do nothing returning id into inserted_id;
    if inserted_id is null then continue;end if;
    count_sent:=count_sent+1;
    title_text:=case when metric_name='first_response' then 'SLA : première réponse en retard' else 'SLA : résolution en retard' end;
    body_text:=left(coalesce(c.subject,'Demande de support')||case when lvl=1 then ' · Alerte équipe' else ' · Escalade administrateur' end,400);
    for recipient in
     select distinct users.user_id from (
      select c.assigned_to as user_id where lvl=1 and c.assigned_to is not null
      union select ps.user_id from public.platform_staff ps where ps.active and ('support.manage'=any(ps.permissions) or 'support'=any(ps.departments) or 'product'=any(ps.departments)) and (lvl=1 or 'support.manage'=any(ps.permissions))
      union select ur.user_id from public.user_roles ur where ur.role='admin'::public.app_role
     ) users where users.user_id is not null
    loop
     insert into public.platform_notifications(user_id,event_key,title,body,action_url)
     values(recipient.user_id,'support.sla.'||metric_name||'.level'||lvl,title_text,body_text,'/support');
    end loop;
   end loop;
  end loop;
 end loop;
 return count_sent;
end;$$;
revoke all on function public.dispatch_eloogo_support_sla_escalations() from public,anon,authenticated;

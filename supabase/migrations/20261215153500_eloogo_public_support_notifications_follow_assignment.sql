create or replace function public.notify_platform_public_support_message()
returns trigger language plpgsql security definer set search_path=pg_catalog,public
as $function$
declare v_name text; v_subject text; v_assignee uuid; v_department text; v_recipient record;
begin
 if new.sender_type<>'visitor' then return new; end if;
 select visitor_name,subject,assigned_to,assigned_department into v_name,v_subject,v_assignee,v_department
  from public.eloogo_public_support_conversations where id=new.conversation_id;
 for v_recipient in
  select distinct recipients.user_id from (
   select v_assignee as user_id where v_assignee is not null
   union select ur.user_id from public.user_roles ur where ur.role::text='admin' and v_assignee is null
   union select ps.user_id from public.platform_staff ps where ps.active=true and v_assignee is null
    and ('support.manage'=any(ps.permissions) or case when coalesce(v_department,'support')='support'
      then 'support'=any(ps.departments) else v_department=any(ps.departments) end)
  ) recipients
  left join public.platform_notification_preferences pref on pref.user_id=recipients.user_id
  where coalesce(pref.in_app_enabled,true)
 loop
  insert into public.platform_notifications(user_id,event_key,title,body,action_url)
  values(v_recipient.user_id,'platform.public.new','Nouveau message d’un visiteur',
   left(coalesce(v_name,'Visiteur')||' · '||coalesce(v_subject,'Message du site ElooGo'),400),
   '/admin?conversation='||new.conversation_id::text);
 end loop;
 return new;
end;
$function$;
revoke all on function public.notify_platform_public_support_message() from public,anon,authenticated;
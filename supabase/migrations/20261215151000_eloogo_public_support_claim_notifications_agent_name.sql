create or replace function public.notify_public_support_agent_claim()
returns trigger language plpgsql security definer set search_path=pg_catalog,public
as $function$
declare v_name text; v_agent text; v_recipient record;
begin
 if old.assigned_to is not null or new.assigned_to is null or new.assigned_to is not distinct from old.assigned_to then return new; end if;
 select visitor_name into v_name from public.eloogo_public_support_conversations where id=new.id;
 select coalesce(ps.display_name,p.full_name,'Un conseiller ElooGo') into v_agent
  from public.platform_staff ps left join public.profiles p on p.id=ps.user_id where ps.user_id=new.assigned_to;
 for v_recipient in
  select distinct recipients.user_id from (
   select ur.user_id from public.user_roles ur where ur.role::text='admin'
   union select ps.user_id from public.platform_staff ps where ps.active
    and ('support.manage'=any(ps.permissions) or 'support'=any(ps.departments))
  ) recipients
  left join public.platform_notification_preferences pref on pref.user_id=recipients.user_id
  where recipients.user_id<>new.assigned_to and coalesce(pref.in_app_enabled,true)
 loop
  insert into public.platform_notifications(user_id,event_key,title,body,action_url)
  values(v_recipient.user_id,'platform.public.claimed','Conversation prise en charge',
   left(coalesce(v_agent,'Un conseiller ElooGo')||' a rejoint la conversation de '||coalesce(v_name,'Visiteur')||'.',400),
   '/admin?conversation='||new.id::text);
 end loop;
 return new;
end;
$function$;
revoke all on function public.notify_public_support_agent_claim() from public,anon,authenticated;
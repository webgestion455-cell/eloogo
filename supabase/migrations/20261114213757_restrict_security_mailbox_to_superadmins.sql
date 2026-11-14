create or replace function public.notify_platform_staff_inbox_reply(
  p_event_key text,
  p_title text,
  p_body text,
  p_action_url text
) returns void
language plpgsql
security definer
set search_path = 'pg_catalog', 'public'
as $function$
declare
  v_recipient record;
  v_conversation_id text;
  v_department text := 'support';
  v_action_url text := p_action_url;
begin
  v_conversation_id := substring(coalesce(p_action_url, '') from '[?&]emailConversation=([0-9a-f-]{36})');
  if v_conversation_id is null then
    v_conversation_id := substring(coalesce(p_action_url, '') from '[?&]conversation=([0-9a-f-]{36})');
  end if;
  if v_conversation_id is not null then
    select department into v_department from public.platform_customer_email_conversations where id=v_conversation_id::uuid;
    v_action_url := '/support?section=emails&emailConversation=' || v_conversation_id;
  end if;
  for v_recipient in
    select distinct candidates.user_id
    from (
      select ur.user_id from public.user_roles ur
      where (coalesce(v_department,'support')='security' and ur.role::text='admin')
         or (coalesce(v_department,'support')<>'security' and ur.role::text in ('admin','support'))
      union
      select ps.user_id from public.platform_staff ps
      where ps.active=true
        and coalesce(v_department,'support')<>'security'
        and (
          ps.department in ('support','product')
          or 'support'=any(coalesce(ps.departments,'{}'::text[]))
          or 'product'=any(coalesce(ps.departments,'{}'::text[]))
          or 'support.manage'=any(coalesce(ps.permissions,'{}'::text[]))
        )
    ) candidates
    left join public.platform_notification_preferences pref on pref.user_id=candidates.user_id
    where coalesce(pref.in_app_enabled,true)
  loop
    insert into public.platform_notifications(user_id,event_key,title,body,action_url)
    values(v_recipient.user_id,left(p_event_key,120),left(p_title,140),left(p_body,400),v_action_url);
  end loop;
end;
$function$;
revoke all on function public.notify_platform_staff_inbox_reply(text,text,text,text) from public, anon, authenticated;
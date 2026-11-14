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
  v_recipient_action_url text;
begin
  v_conversation_id := substring(coalesce(p_action_url, '') from '[?&]emailConversation=([0-9a-f-]{36})');
  if v_conversation_id is null then
    v_conversation_id := substring(coalesce(p_action_url, '') from '[?&]conversation=([0-9a-f-]{36})');
  end if;

  if v_conversation_id is not null and p_event_key = 'platform.email.reply' then
    select department into v_department
    from public.platform_customer_email_conversations
    where id = v_conversation_id::uuid;
  end if;

  for v_recipient in
    select candidates.user_id, bool_or(candidates.is_admin) as is_admin
    from (
      select ur.user_id, (ur.role::text = 'admin') as is_admin
      from public.user_roles ur
      where (coalesce(v_department,'support') = 'security' and ur.role::text = 'admin')
         or (coalesce(v_department,'support') <> 'security' and ur.role::text in ('admin','support'))
      union all
      select ps.user_id, false as is_admin
      from public.platform_staff ps
      where ps.active = true
        and coalesce(v_department,'support') <> 'security'
        and (
          ps.department in ('support','product')
          or 'support' = any(coalesce(ps.departments,'{}'::text[]))
          or 'product' = any(coalesce(ps.departments,'{}'::text[]))
          or 'support.manage' = any(coalesce(ps.permissions,'{}'::text[]))
        )
    ) candidates
    left join public.platform_notification_preferences pref on pref.user_id = candidates.user_id
    where coalesce(pref.in_app_enabled,true)
    group by candidates.user_id
  loop
    v_recipient_action_url := v_action_url;
    if p_event_key = 'platform.email.reply' and v_conversation_id is not null then
      if v_recipient.is_admin then
        v_recipient_action_url := '/admin?section=outreach&conversation=' || v_conversation_id;
      else
        v_recipient_action_url := '/support?section=emails&emailConversation=' || v_conversation_id;
      end if;
    end if;
    insert into public.platform_notifications(user_id,event_key,title,body,action_url)
    values(v_recipient.user_id,left(p_event_key,120),left(p_title,140),left(p_body,400),v_recipient_action_url);
  end loop;
end;
$function$;
revoke all on function public.notify_platform_staff_inbox_reply(text,text,text,text) from public, anon, authenticated;

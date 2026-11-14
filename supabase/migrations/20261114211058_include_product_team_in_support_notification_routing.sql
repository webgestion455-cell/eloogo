-- Include active Support and Product team members in support notifications while preserving per-workspace destinations.

CREATE OR REPLACE FUNCTION public.notify_platform_contact_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_recipient record;
  v_action_url text;
begin
  for v_recipient in
    select distinct recipients.user_id
    from (
      select ur.user_id
      from public.user_roles ur
      where ur.role::text = 'admin'
      union
      select ps.user_id
      from public.platform_staff ps
      where ps.active = true
        and (
          ps.department in ('support', 'product')
          or 'support' = any(coalesce(ps.departments, '{}'::text[]))
          or 'product' = any(coalesce(ps.departments, '{}'::text[]))
          or 'support.manage' = any(coalesce(ps.permissions, '{}'::text[]))
        )
    ) recipients
    left join public.platform_notification_preferences pref on pref.user_id = recipients.user_id
    where coalesce(pref.in_app_enabled, true)
  loop
    if exists (
      select 1 from public.user_roles ur
      where ur.user_id = v_recipient.user_id and ur.role::text = 'admin'
    ) then
      v_action_url := '/admin?section=contact-forms&contact=' || new.id::text;
    else
      v_action_url := '/support?section=inbox&tab=contact&contact=' || new.id::text;
    end if;

    insert into public.platform_notifications(user_id, event_key, title, body, action_url)
    values(
      v_recipient.user_id,
      'platform.contact.new',
      'Nouveau message de contact',
      left(coalesce(nullif(new.topic, ''), 'Message reçu depuis le site ElooGo'), 400),
      v_action_url
    );
  end loop;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.notify_platform_public_support_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_name text;
  v_subject text;
  v_recipient record;
  v_action_url text;
begin
  if new.sender_type <> 'visitor' then return new; end if;

  select visitor_name, subject
    into v_name, v_subject
  from public.eloogo_public_support_conversations
  where id = new.conversation_id;

  for v_recipient in
    select distinct recipients.user_id
    from (
      select ur.user_id
      from public.user_roles ur
      where ur.role::text = 'admin'
      union
      select ps.user_id
      from public.platform_staff ps
      where ps.active = true
        and (
          ps.department in ('support', 'product')
          or 'support' = any(coalesce(ps.departments, '{}'::text[]))
          or 'product' = any(coalesce(ps.departments, '{}'::text[]))
          or 'support.manage' = any(coalesce(ps.permissions, '{}'::text[]))
        )
    ) recipients
    left join public.platform_notification_preferences pref on pref.user_id = recipients.user_id
    where coalesce(pref.in_app_enabled, true)
  loop
    if exists (
      select 1 from public.user_roles ur
      where ur.user_id = v_recipient.user_id and ur.role::text = 'admin'
    ) then
      v_action_url := '/admin?section=site-visitors&conversation=' || new.conversation_id::text;
    else
      v_action_url := '/support?section=inbox&tab=public&publicConversation=' || new.conversation_id::text;
    end if;

    insert into public.platform_notifications(user_id, event_key, title, body, action_url)
    values(
      v_recipient.user_id,
      'platform.public.new',
      'Nouveau message d’un visiteur',
      left(coalesce(v_name, 'Visiteur') || ' · ' || coalesce(v_subject, 'Message du site ElooGo'), 400),
      v_action_url
    );
  end loop;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.notify_platform_staff_inbox_reply(p_event_key text, p_title text, p_body text, p_action_url text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_recipient record;
  v_action_url text;
  v_conversation_id text;
begin
  for v_recipient in
    select distinct candidates.user_id
    from (
      select ur.user_id
      from public.user_roles ur
      where ur.role::text in ('admin', 'support')
      union
      select ps.user_id
      from public.platform_staff ps
      where ps.active = true
        and (
          ps.department in ('support', 'product')
          or 'support' = any(coalesce(ps.departments, '{}'::text[]))
          or 'product' = any(coalesce(ps.departments, '{}'::text[]))
          or 'support.manage' = any(coalesce(ps.permissions, '{}'::text[]))
        )
    ) candidates
    left join public.platform_notification_preferences pref on pref.user_id = candidates.user_id
    where coalesce(pref.in_app_enabled, true)
  loop
    v_action_url := p_action_url;
    if p_event_key = 'platform.email.reply'
       and not exists (
         select 1 from public.user_roles ur
         where ur.user_id = v_recipient.user_id and ur.role::text = 'admin'
       ) then
      v_conversation_id := substring(coalesce(p_action_url, '') from '[?&]conversation=([0-9a-f-]{36})');
      if v_conversation_id is not null then
        v_action_url := '/support?section=emails&emailConversation=' || v_conversation_id;
      end if;
    end if;

    insert into public.platform_notifications(user_id, event_key, title, body, action_url)
    values(v_recipient.user_id, left(p_event_key, 120), left(p_title, 140), left(p_body, 400), v_action_url);
  end loop;
end;
$function$;
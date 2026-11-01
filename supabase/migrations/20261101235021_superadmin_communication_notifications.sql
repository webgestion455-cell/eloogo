-- Route inbound platform communication events to the Super Admin notification center.
-- The existing platform_notifications AFTER INSERT trigger dispatches web push,
-- so these inserts are delivered in-app in real time and to subscribed devices offline.

create or replace function public.notify_platform_public_support_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_subject text;
  v_recipient record;
begin
  if new.sender_type <> 'visitor' then return new; end if;
  select visitor_name, subject into v_name, v_subject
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
        and ('support.manage' = any(ps.permissions) or 'support' = any(ps.departments))
    ) recipients
    left join public.platform_notification_preferences pref on pref.user_id = recipients.user_id
    where coalesce(pref.in_app_enabled, true)
  loop
    insert into public.platform_notifications(user_id,event_key,title,body,action_url)
    values (
      v_recipient.user_id,
      'platform.public.new',
      'Nouveau message d’un visiteur',
      left(coalesce(v_name, 'Visiteur') || ' · ' || coalesce(v_subject, 'Message du site ElooGo'), 400),
      '/admin?conversation=' || new.conversation_id::text
    );
  end loop;
  return new;
end;
$$;

drop trigger if exists platform_public_support_incoming_notification on public.eloogo_public_support_messages;
create trigger platform_public_support_incoming_notification
after insert on public.eloogo_public_support_messages
for each row execute function public.notify_platform_public_support_message();

create or replace function public.notify_platform_customer_email_reply()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer text;
  v_subject text;
  v_recipient record;
begin
  if new.sender_type <> 'customer' or new.delivery_status <> 'received' then return new; end if;
  select customer_name, subject into v_customer, v_subject
  from public.platform_customer_email_conversations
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
        and ('support.manage' = any(ps.permissions) or 'support' = any(ps.departments))
    ) recipients
    left join public.platform_notification_preferences pref on pref.user_id = recipients.user_id
    where coalesce(pref.in_app_enabled, true)
  loop
    insert into public.platform_notifications(user_id,event_key,title,body,action_url)
    values (
      v_recipient.user_id,
      'platform.email.reply',
      'Nouvelle réponse reçue par e-mail',
      left(coalesce(v_customer, 'Contact externe') || ' · ' || coalesce(v_subject, 'Correspondance ElooGo'), 400),
      '/admin?conversation=' || new.conversation_id::text
    );
  end loop;
  return new;
end;
$$;

drop trigger if exists platform_customer_email_reply_notification on public.platform_customer_email_messages;
create trigger platform_customer_email_reply_notification
after insert on public.platform_customer_email_messages
for each row execute function public.notify_platform_customer_email_reply();

create or replace function public.notify_platform_contact_reply()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_topic text;
  v_recipient record;
begin
  if new.delivery_status <> 'received' then return new; end if;
  select name, topic into v_name, v_topic
  from public.contact_messages where id = new.contact_message_id;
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
        and ('support.manage' = any(ps.permissions) or 'support' = any(ps.departments))
    ) recipients
    left join public.platform_notification_preferences pref on pref.user_id = recipients.user_id
    where coalesce(pref.in_app_enabled, true)
  loop
    insert into public.platform_notifications(user_id,event_key,title,body,action_url)
    values (
      v_recipient.user_id,
      'platform.contact.reply',
      'Nouvelle réponse au formulaire de contact',
      left(coalesce(v_name, 'Contact') || ' · ' || coalesce(v_topic, 'Demande de contact'), 400),
      '/admin?contact=' || new.contact_message_id::text
    );
  end loop;
  return new;
end;
$$;

drop trigger if exists platform_contact_reply_notification on public.contact_message_replies;
create trigger platform_contact_reply_notification
after insert on public.contact_message_replies
for each row execute function public.notify_platform_contact_reply();

create or replace function public.notify_platform_contact_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recipient record;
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
        and ('support.manage' = any(ps.permissions) or 'support' = any(ps.departments))
    ) recipients
    left join public.platform_notification_preferences pref on pref.user_id = recipients.user_id
    where coalesce(pref.in_app_enabled, true)
  loop
    insert into public.platform_notifications(user_id,event_key,title,body,action_url)
    values (
      v_recipient.user_id,
      'platform.contact.new',
      'Nouveau message de contact',
      left(coalesce(nullif(new.topic,''),'Message reçu depuis le site ElooGo'), 400),
      '/admin?contact=' || new.id::text
    );
  end loop;
  return new;
end;
$$;

-- Trigger-only execution; prevent direct invocation from client roles.
revoke all on function public.notify_platform_public_support_message() from public, anon, authenticated;
revoke all on function public.notify_platform_customer_email_reply() from public, anon, authenticated;
revoke all on function public.notify_platform_contact_reply() from public, anon, authenticated;
revoke all on function public.notify_platform_contact_message() from public, anon, authenticated;

-- Permit validated deep links to the correct Super Admin communication thread.
alter table public.platform_notifications drop constraint if exists platform_notifications_action_url_check;
alter table public.platform_notifications add constraint platform_notifications_action_url_check
check (
 action_url = any (array['/admin'::text, '/support'::text])
 or action_url ~ '^/support[?]conversation=[0-9a-f-]{36}$'
 or action_url ~ '^/admin[?](conversation|contact)=[0-9a-f-]{36}$'
);

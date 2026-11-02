-- Transactional notifications for inbound platform e-mail and contact-form replies.
-- Inserting the inbound message and its notification happens in one database transaction.

create or replace function public.notify_platform_staff_inbox_reply(
  p_event_key text,
  p_title text,
  p_body text,
  p_action_url text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recipient record;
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
          ps.department = 'support'
          or 'support' = any(coalesce(ps.departments, '{}'::text[]))
          or 'support.manage' = any(coalesce(ps.permissions, '{}'::text[]))
          or 'email.manage' = any(coalesce(ps.permissions, '{}'::text[]))
        )
    ) candidates
    left join public.platform_notification_preferences pref on pref.user_id = candidates.user_id
    where coalesce(pref.in_app_enabled, true)
  loop
    insert into public.platform_notifications(user_id, event_key, title, body, action_url)
    values(v_recipient.user_id, left(p_event_key, 120), left(p_title, 140), left(p_body, 400), p_action_url);
  end loop;
end;
$$;

create or replace function public.notify_platform_customer_email_reply()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conversation public.platform_customer_email_conversations%rowtype;
begin
  if new.sender_type <> 'customer' or new.resend_email_id is null then
    return new;
  end if;

  select * into v_conversation
  from public.platform_customer_email_conversations
  where id = new.conversation_id;

  if not found then return new; end if;

  perform public.notify_platform_staff_inbox_reply(
    'platform.email.reply',
    'Nouvelle réponse à un e-mail externe',
    coalesce(v_conversation.customer_name, 'Client') || ' : '
      || left(regexp_replace(coalesce(new.body_text, ''), '\s+', ' ', 'g'), 160),
    '/admin?section=outreach&conversation=' || new.conversation_id::text
  );
  return new;
end;
$$;

create or replace function public.notify_platform_contact_form_email_reply()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_contact public.contact_messages%rowtype;
begin
  if new.author_id is not null or new.resend_email_id is null or new.delivery_status <> 'received' then
    return new;
  end if;

  select * into v_contact
  from public.contact_messages
  where id = new.contact_message_id;

  if not found then return new; end if;

  perform public.notify_platform_staff_inbox_reply(
    'platform.contact.reply',
    'Nouvelle réponse au formulaire de contact',
    coalesce(v_contact.name, new.author_name, 'Visiteur') || ' : '
      || left(regexp_replace(coalesce(new.body_text, ''), '\s+', ' ', 'g'), 160),
    '/admin?section=contact-forms&contact=' || new.contact_message_id::text
  );
  return new;
end;
$$;

drop trigger if exists platform_customer_email_reply_notification on public.platform_customer_email_messages;
create trigger platform_customer_email_reply_notification
after insert on public.platform_customer_email_messages
for each row execute function public.notify_platform_customer_email_reply();

drop trigger if exists platform_contact_form_email_reply_notification on public.contact_message_replies;
create trigger platform_contact_form_email_reply_notification
after insert on public.contact_message_replies
for each row execute function public.notify_platform_contact_form_email_reply();

revoke all on function public.notify_platform_staff_inbox_reply(text, text, text, text) from public, anon, authenticated;
revoke all on function public.notify_platform_customer_email_reply() from public, anon, authenticated;
revoke all on function public.notify_platform_contact_form_email_reply() from public, anon, authenticated;

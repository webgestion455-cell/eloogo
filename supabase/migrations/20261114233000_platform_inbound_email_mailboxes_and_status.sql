-- Multi-address ElooGo inbound email inbox, safe status transitions and department-aware notifications.
alter table public.platform_customer_email_conversations
  alter column created_by drop not null;

alter table public.platform_customer_email_conversations
  add column if not exists mailbox_address text not null default 'support@eloogo.app',
  add column if not exists department text not null default 'support';

do $$
begin
  if not exists (select 1 from pg_constraint where conname='platform_customer_email_mailbox_address_check') then
    alter table public.platform_customer_email_conversations
      add constraint platform_customer_email_mailbox_address_check
      check (mailbox_address = any (array[
        'support@eloogo.app','security@eloogo.app','contact@eloogo.app',
        'billing@eloogo.app','partnerships@eloogo.app','sales@eloogo.app',
        'privacy@eloogo.app','abuse@eloogo.app','info@eloogo.app'
      ]));
  end if;
  if not exists (select 1 from pg_constraint where conname='platform_customer_email_department_check') then
    alter table public.platform_customer_email_conversations
      add constraint platform_customer_email_department_check
      check (department = any (array['support','security']));
  end if;
end $$;

create index if not exists platform_customer_email_mailbox_status_idx
  on public.platform_customer_email_conversations(mailbox_address, status, last_message_at desc);
create index if not exists platform_customer_email_department_idx
  on public.platform_customer_email_conversations(department, last_message_at desc);

-- Remove the ElooGo-wide sign-off from templates: the sending agent's configured signature is appended separately.
update public.eloogo_support_canned_replies
set body_html = regexp_replace(
  regexp_replace(body_html, '(?:<br\\s*/?>|\\s)*Cordialement,(?:<br\\s*/?>|\\s)*L[’'']équipe ElooGo', '', 'gi'),
  '<p[^>]*>\\s*</p>', '', 'gi'
)
where body_html ~* 'Cordialement,\\s*(<br\\s*/?>|\\s)*L[’'']équipe ElooGo';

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
    select department into v_department
    from public.platform_customer_email_conversations
    where id = v_conversation_id::uuid;
    v_action_url := '/support?section=emails&emailConversation=' || v_conversation_id;
  end if;

  for v_recipient in
    select distinct candidates.user_id
    from (
      select ur.user_id
      from public.user_roles ur
      where (coalesce(v_department, 'support') = 'security' and ur.role::text = 'admin')
         or (coalesce(v_department, 'support') <> 'security' and ur.role::text in ('admin','support'))
      union
      select ps.user_id
      from public.platform_staff ps
      where ps.active = true
        and (
          (coalesce(v_department, 'support') = 'security' and (
            ps.department = 'security'
            or 'security' = any(coalesce(ps.departments, '{}'::text[]))
            or 'security.manage' = any(coalesce(ps.permissions, '{}'::text[]))
          ))
          or
          (coalesce(v_department, 'support') <> 'security' and (
            ps.department in ('support','product')
            or 'support' = any(coalesce(ps.departments, '{}'::text[]))
            or 'product' = any(coalesce(ps.departments, '{}'::text[]))
            or 'support.manage' = any(coalesce(ps.permissions, '{}'::text[]))
          ))
        )
    ) candidates
    left join public.platform_notification_preferences pref on pref.user_id = candidates.user_id
    where coalesce(pref.in_app_enabled, true)
  loop
    insert into public.platform_notifications(user_id,event_key,title,body,action_url)
    values(v_recipient.user_id,left(p_event_key,120),left(p_title,140),left(p_body,400),v_action_url);
  end loop;
end;
$function$;

create or replace function public.notify_platform_customer_email_reply()
returns trigger
language plpgsql
security definer
set search_path = 'pg_catalog', 'public'
as $function$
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
    'Nouvel e-mail reçu · ' || coalesce(v_conversation.mailbox_address, 'support@eloogo.app'),
    coalesce(v_conversation.customer_name, 'Client') || ' : ' ||
      left(regexp_replace(coalesce(new.body_text, ''), '\\s+', ' ', 'g'), 160),
    '/support?section=emails&emailConversation=' || new.conversation_id::text
  );
  return new;
end;
$function$;

revoke all on function public.notify_platform_staff_inbox_reply(text,text,text,text) from public, anon, authenticated;
revoke all on function public.notify_platform_customer_email_reply() from public, anon, authenticated;

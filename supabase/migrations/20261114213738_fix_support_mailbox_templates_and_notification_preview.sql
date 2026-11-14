-- Normalize canned replies without the platform-wide signature and keep notification previews readable.
update public.eloogo_support_canned_replies
set body_html = replace(
  replace(body_html, 'Cordialement,<br>L’équipe ElooGo', ''),
  '<p></p>', ''
)
where body_html like '%Cordialement,<br>L’équipe ElooGo%';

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
      left(regexp_replace(coalesce(new.body_text, ''), '[[:space:]]+', ' ', 'g'), 160),
    '/support?section=emails&emailConversation=' || new.conversation_id::text
  );
  return new;
end;
$function$;

revoke all on function public.notify_platform_customer_email_reply() from public, anon, authenticated;

-- Never expose the internal rich-text storage marker in support notifications.
-- The support composer stores rich replies as [[ELOOGO_HTML_V1]]:<html>.
-- Conversation previews already use support_message_preview(); notifications must use it too.
create or replace function public.notify_eloogo_support_message_recipients()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_slug text;
  v_tenant_name text;
  v_recipient record;
  v_preview text;
begin
  select t.slug, t.name into v_slug, v_tenant_name
  from public.tenants t where t.id = new.tenant_id;

  if v_slug is null then return new; end if;
  v_preview := public.support_message_preview(new.body);

  if new.sender_type = 'business' then
    for v_recipient in
      select ur.user_id
      from public.user_roles ur
      left join public.platform_notification_preferences pnp on pnp.user_id = ur.user_id
      where ur.role in ('admin','support')
        and ur.user_id <> new.sender_id
        and coalesce(pnp.in_app_enabled, true)
    loop
      begin
        insert into public.platform_notifications(user_id,event_key,title,body,action_url)
        values (
          v_recipient.user_id, 'support.business_message',
          'Nouveau message d’une entreprise',
          left(v_tenant_name || ' : ' || coalesce(v_preview, ''), 400),
          '/support?conversation=' || new.conversation_id::text
        );
      exception when others then
        raise warning 'ElooGo support notification failed for recipient %, conversation %: %',
          v_recipient.user_id, new.conversation_id, sqlerrm;
      end;
    end loop;
  elsif new.sender_type = 'eloogo' then
    for v_recipient in
      select tm.user_id
      from public.tenant_members tm
      left join public.notification_preferences np
        on np.user_id = tm.user_id and np.tenant_id = tm.tenant_id
      where tm.tenant_id = new.tenant_id
        and tm.role = 'owner'
        and tm.user_id <> new.sender_id
        and coalesce(np.in_app_enabled, true)
    loop
      begin
        insert into public.notifications(tenant_id,user_id,event_key,title,body,action_url,entity_type,entity_id)
        values (
          new.tenant_id, v_recipient.user_id, 'support.owner_reply',
          'Nouvelle réponse du support ElooGo', left(coalesce(v_preview, ''), 400),
          '/app/' || v_slug || '?supportConversation=' || new.conversation_id::text,
          'support', new.conversation_id
        );
      exception when others then
        raise warning 'ElooGo owner notification failed for recipient %, conversation %: %',
          v_recipient.user_id, new.conversation_id, sqlerrm;
      end;
    end loop;
  end if;
  return new;
exception when others then
  -- Notification delivery must never prevent the actual support message from being stored.
  raise warning 'ElooGo support notification dispatch failed for conversation %: %',
    new.conversation_id, sqlerrm;
  return new;
end;
$function$;

-- Remove the internal format marker from notifications already generated.
update public.notifications
set body = public.support_message_preview(body)
where event_key = 'support.owner_reply'
  and body ~* '\[\[ELOOGO[ _]HTML[ _]V1\]\]';

update public.platform_notifications
set body = public.support_message_preview(body)
where event_key = 'support.business_message'
  and body ~* '\[\[ELOOGO[ _]HTML[ _]V1\]\]';

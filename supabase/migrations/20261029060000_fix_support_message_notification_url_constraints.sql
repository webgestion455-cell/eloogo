-- Fix support chat message failures caused by notification action_url CHECK constraints.
-- Notifications are side effects and must never prevent a message from being stored.

alter table public.notifications
  drop constraint if exists notifications_action_url_check;
alter table public.notifications
  add constraint notifications_action_url_check
  check (
    action_url ~ '^/app/[a-z0-9-]+(/[a-z0-9_-]+)*$'
    or action_url ~ '^/app/[a-z0-9-]+/(messages|chat-clients)\?conversation=[0-9a-f-]{36}$'
    or action_url ~ '^/app/[a-z0-9-]+\?supportConversation=[0-9a-f-]{36}$'
    or action_url ~ '^/s/[a-z0-9-]+$'
    or action_url ~ '^/track/[a-f0-9]{32}$'
  );

alter table public.platform_notifications
  drop constraint if exists platform_notifications_action_url_check;
alter table public.platform_notifications
  add constraint platform_notifications_action_url_check
  check (
    action_url = any (array['/admin', '/support'])
    or action_url ~ '^/support\?conversation=[0-9a-f-]{36}$'
  );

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
begin
  select t.slug, t.name into v_slug, v_tenant_name
  from public.tenants t where t.id = new.tenant_id;

  if v_slug is null then return new; end if;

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
          left(v_tenant_name || ' : ' || new.body, 400),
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
          'Nouvelle réponse du support ElooGo', left(new.body, 400),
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
  -- Fail closed for notification delivery, not for the actual support message.
  raise warning 'ElooGo support notification dispatch failed for conversation %: %',
    new.conversation_id, sqlerrm;
  return new;
end;
$function$;

revoke all on function public.notify_eloogo_support_message_recipients() from public, anon, authenticated;

-- New-device email approval challenges are server-only; the browser cannot read or mutate them.
create table if not exists public.device_login_challenges (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null,
  code_hash text not null,
  attempts integer not null default 0 check (attempts between 0 and 5),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (user_id, device_id)
);
alter table public.device_login_challenges enable row level security;
revoke all on table public.device_login_challenges from public, anon, authenticated;
grant all on table public.device_login_challenges to service_role;

-- A browser must not be able to self-register a device as trusted.
drop policy if exists "own devices" on public.user_devices;
create policy "read own devices" on public.user_devices
  for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete, truncate, references, trigger on public.user_devices from public, anon, authenticated;
grant select on public.user_devices to authenticated;
grant all on public.user_devices to service_role;

-- Conversation-specific notification links are limited to these two known destinations.
alter table public.notifications drop constraint if exists notifications_action_url_check;
alter table public.notifications add constraint notifications_action_url_check check (
  action_url ~ '^/app/[a-z0-9-]+(/[a-z0-9_-]+)*$'
  or action_url ~ '^/app/[a-z0-9-]+/(messages|chat-clients)\?conversation=[0-9a-f-]{36}$'
  or action_url ~ '^/s/[a-z0-9-]+$'
  or action_url ~ '^/track/[a-f0-9]{32}$'
);

create or replace function public.notify_tenant_message_recipients()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_type text;
  v_title text;
  v_slug text;
  v_tenant_name text;
  v_sector text;
  v_sender_name text;
  v_recipient record;
  v_action_url text;
begin
  select c.type, c.title, t.slug, t.name, t.sector
    into v_type, v_title, v_slug, v_tenant_name, v_sector
  from public.tenant_conversations c
  join public.tenants t on t.id = c.tenant_id
  where c.id = new.conversation_id and c.tenant_id = new.tenant_id;

  if not found or v_slug is null then return new; end if;

  if v_type in ('internal_direct','internal_group') and new.sender_type = 'member' then
    select coalesce(nullif(tm.display_name,''), tm.role, 'Un membre')
      into v_sender_name
    from public.tenant_members tm
    where tm.tenant_id = new.tenant_id and tm.user_id = new.sender_id;

    v_action_url := '/app/' || v_slug || '/messages?conversation=' || new.conversation_id::text;
    for v_recipient in
      select p.user_id
      from public.tenant_conversation_participants p
      left join public.notification_preferences np
        on np.user_id = p.user_id and np.tenant_id = p.tenant_id
      where p.conversation_id = new.conversation_id
        and p.tenant_id = new.tenant_id
        and p.user_id <> new.sender_id
        and p.left_at is null
        and coalesce(np.in_app_enabled, true)
    loop
      insert into public.notifications(tenant_id,user_id,event_key,title,body,action_url,entity_type,entity_id)
      values (
        new.tenant_id, v_recipient.user_id, 'message.internal',
        case when v_type = 'internal_group' then 'Nouveau message de groupe' else 'Nouveau message privé' end,
        left(coalesce(v_sender_name,'Un membre') || ' : ' || new.body, 400),
        v_action_url, 'message', new.id
      );
    end loop;
  elsif v_type = 'customer_chat' and new.sender_type = 'visitor' then
    v_action_url := '/app/' || v_slug || '/chat-clients?conversation=' || new.conversation_id::text;
    for v_recipient in
      select tm.user_id
      from public.tenant_members tm
      left join public.notification_preferences np
        on np.user_id = tm.user_id and np.tenant_id = tm.tenant_id
      where tm.tenant_id = new.tenant_id
        and coalesce(np.in_app_enabled, true)
        and (
          tm.role in ('owner','admin','manager','director')
          or exists (
            select 1 from public.role_permissions rp
            where rp.sector = v_sector and rp.role = tm.role
              and rp.permission = 'messages.manage'
          )
        )
    loop
      insert into public.notifications(tenant_id,user_id,event_key,title,body,action_url,entity_type,entity_id)
      values (
        new.tenant_id, v_recipient.user_id, 'chat.customer',
        'Nouveau message depuis votre site',
        left(coalesce(v_title,'Un visiteur') || ' : ' || new.body, 400),
        v_action_url, 'message', new.id
      );
    end loop;
  end if;
  return new;
end;
$function$;

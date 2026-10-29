-- Push notifications for anonymous visitors using the public customer chat (widget or standalone link).
create table if not exists public.public_chat_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  visitor_id uuid not null references public.tenant_chat_visitors(id) on delete cascade,
  endpoint text not null check (endpoint like 'https://%'),
  subscription jsonb not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  constraint public_chat_push_subscription_unique unique(visitor_id, endpoint)
);
create index if not exists public_chat_push_visitor_idx
  on public.public_chat_push_subscriptions(tenant_id, visitor_id);
alter table public.public_chat_push_subscriptions enable row level security;
revoke all on public.public_chat_push_subscriptions from public, anon, authenticated;
grant all on public.public_chat_push_subscriptions to service_role;

create or replace function public.dispatch_public_chat_reply_push()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_type text;
  v_visitor_id uuid;
  v_token text;
begin
  if new.sender_type <> 'member' then return new; end if;

  select c.type, c.visitor_id
    into v_type, v_visitor_id
  from public.tenant_conversations c
  where c.id = new.conversation_id and c.tenant_id = new.tenant_id;

  if not found or v_type <> 'customer_chat' or v_visitor_id is null then return new; end if;

  select dispatch_token into v_token
  from public.notification_system_config where id = true;
  if v_token is null then return new; end if;

  perform net.http_post(
    url := 'https://oibvuplacrxpycqcfwmy.supabase.co/functions/v1/eloogo-notification-dispatch',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-eloogo-dispatch-token', v_token
    ),
    body := jsonb_build_object(
      'action', 'public_chat_reply',
      'conversation_id', new.conversation_id::text,
      'message_id', new.id::text
    )
  );
  return new;
exception when others then
  raise warning 'ElooGo public chat push could not be queued: %', SQLERRM;
  return new;
end;
$function$;

drop trigger if exists tenant_messages_public_chat_reply_push on public.tenant_messages;
create trigger tenant_messages_public_chat_reply_push
after insert on public.tenant_messages
for each row execute function public.dispatch_public_chat_reply_push();

create table if not exists public.eloogo_public_support_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.eloogo_public_support_conversations(id) on delete cascade,
  endpoint text not null check (endpoint like 'https://%'),
  subscription jsonb not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  unique (conversation_id, endpoint)
);
alter table public.eloogo_public_support_push_subscriptions enable row level security;
revoke all on public.eloogo_public_support_push_subscriptions from anon, authenticated;
create or replace function public.dispatch_public_support_reply_push()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_token text;
begin
  if new.sender_type <> 'eloogo' then return new; end if;
  select dispatch_token into v_token from public.notification_system_config where id = true;
  if v_token is null then return new; end if;
  perform net.http_post(
    url := 'https://oibvuplacrxpycqcfwmy.supabase.co/functions/v1/eloogo-notification-dispatch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-eloogo-dispatch-token', v_token),
    body := jsonb_build_object('action', 'public_support_reply', 'conversation_id', new.conversation_id::text, 'message_id', new.id::text)
  );
  return new;
exception when others then
  raise warning 'ElooGo public support push could not be queued: %', SQLERRM;
  return new;
end;
$function$;
revoke all on function public.dispatch_public_support_reply_push() from public, anon, authenticated;
drop trigger if exists dispatch_public_support_reply_push on public.eloogo_public_support_messages;
create trigger dispatch_public_support_reply_push
after insert on public.eloogo_public_support_messages
for each row when (new.sender_type = 'eloogo')
execute function public.dispatch_public_support_reply_push();

create table if not exists public.eloogo_public_support_conversations (
  id uuid primary key default gen_random_uuid(),
  visitor_token_hash text not null unique,
  visitor_name text not null check (char_length(btrim(visitor_name)) between 2 and 100),
  visitor_email text,
  subject text not null default 'Question sur ElooGo' check (char_length(btrim(subject)) between 2 and 160),
  status text not null default 'open' check (status in ('open','in_progress','resolved')),
  last_message_at timestamptz not null default now(),
  last_message_preview text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists eloogo_public_support_last_message_idx on public.eloogo_public_support_conversations (last_message_at desc);
create table if not exists public.eloogo_public_support_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.eloogo_public_support_conversations(id) on delete cascade,
  sender_type text not null check (sender_type in ('visitor','eloogo')),
  sender_id uuid references auth.users(id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists eloogo_public_support_messages_thread_idx on public.eloogo_public_support_messages (conversation_id, created_at);
alter table public.eloogo_public_support_conversations enable row level security;
alter table public.eloogo_public_support_messages enable row level security;
revoke all on public.eloogo_public_support_conversations from anon, authenticated;
revoke all on public.eloogo_public_support_messages from anon, authenticated;
grant select, update on public.eloogo_public_support_conversations to authenticated;
grant select, insert on public.eloogo_public_support_messages to authenticated;
drop policy if exists "platform support reads public support conversations" on public.eloogo_public_support_conversations;
create policy "platform support reads public support conversations" on public.eloogo_public_support_conversations for select to authenticated using (claim_platform_support());
drop policy if exists "platform support updates public support conversations" on public.eloogo_public_support_conversations;
create policy "platform support updates public support conversations" on public.eloogo_public_support_conversations for update to authenticated using (claim_platform_support()) with check (claim_platform_support());
drop policy if exists "platform support reads public support messages" on public.eloogo_public_support_messages;
create policy "platform support reads public support messages" on public.eloogo_public_support_messages for select to authenticated using (claim_platform_support());
drop policy if exists "platform support replies to public support messages" on public.eloogo_public_support_messages;
create policy "platform support replies to public support messages" on public.eloogo_public_support_messages for insert to authenticated with check (sender_type = 'eloogo' and sender_id = auth.uid() and claim_platform_support());

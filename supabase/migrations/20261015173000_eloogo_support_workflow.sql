-- Extend native ElooGo support workflow without touching existing conversation history.
alter table public.eloogo_support_conversations
  add column if not exists category text not null default 'general'
    check (category in ('technical','account','subscription','billing','general')),
  add column if not exists priority text not null default 'normal'
    check (priority in ('low','normal','high','urgent')),
  add column if not exists assigned_to uuid references auth.users(id) on delete set null;

alter table public.eloogo_support_conversations
  drop constraint if exists eloogo_support_conversations_status_check;
alter table public.eloogo_support_conversations
  add constraint eloogo_support_conversations_status_check
  check (status in ('open','in_progress','waiting','resolved')) not valid;
alter table public.eloogo_support_conversations
  validate constraint eloogo_support_conversations_status_check;

create index if not exists eloogo_support_conversations_queue_idx
  on public.eloogo_support_conversations (status, priority, last_message_at desc);
create index if not exists eloogo_support_conversations_assignee_idx
  on public.eloogo_support_conversations (assigned_to, status, last_message_at desc);

create table if not exists public.eloogo_support_notes (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.eloogo_support_conversations(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete restrict,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists eloogo_support_notes_thread_idx
  on public.eloogo_support_notes (conversation_id, created_at);

alter table public.eloogo_support_notes enable row level security;
revoke all on table public.eloogo_support_notes from public, anon;
revoke update, delete, truncate, references, trigger on table public.eloogo_support_notes from authenticated;
grant select, insert on table public.eloogo_support_notes to authenticated;
drop policy if exists "platform support reads internal notes" on public.eloogo_support_notes;
create policy "platform support reads internal notes"
  on public.eloogo_support_notes for select to authenticated
  using (
    public.claim_platform_support()
    and exists (
      select 1 from public.eloogo_support_conversations c
      where c.id = eloogo_support_notes.conversation_id
        and c.tenant_id = eloogo_support_notes.tenant_id
    )
  );
drop policy if exists "platform support writes internal notes" on public.eloogo_support_notes;
create policy "platform support writes internal notes"
  on public.eloogo_support_notes for insert to authenticated
  with check (
    author_id = auth.uid()
    and public.claim_platform_support()
    and exists (
      select 1 from public.eloogo_support_conversations c
      where c.id = eloogo_support_notes.conversation_id
        and c.tenant_id = eloogo_support_notes.tenant_id
    )
  );

grant update (status, category, priority, assigned_to, updated_at)
  on public.eloogo_support_conversations to authenticated;

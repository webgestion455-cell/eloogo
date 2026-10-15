-- In-app support conversations between tenant teams and the ElooGo support identity.
create table if not exists public.eloogo_support_conversations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  subject text not null default 'Assistance ElooGo',
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_by uuid not null references auth.users(id),
  last_message_at timestamptz not null default now(),
  last_message_preview text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists eloogo_support_one_open_thread_per_tenant
  on public.eloogo_support_conversations(tenant_id) where status = 'open';
create index if not exists eloogo_support_conversations_recent_idx
  on public.eloogo_support_conversations(last_message_at desc);

create table if not exists public.eloogo_support_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.eloogo_support_conversations(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  sender_id uuid not null references auth.users(id),
  sender_type text not null check (sender_type in ('business', 'eloogo')),
  body text not null check (char_length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists eloogo_support_messages_thread_idx
  on public.eloogo_support_messages(conversation_id, created_at);

alter table public.eloogo_support_conversations enable row level security;
alter table public.eloogo_support_messages enable row level security;

drop policy if exists "support conversation participants can read" on public.eloogo_support_conversations;
create policy "support conversation participants can read"
on public.eloogo_support_conversations for select to authenticated
using (
  public.claim_platform_admin()
  or exists (
    select 1 from public.tenant_members m
    where m.tenant_id = eloogo_support_conversations.tenant_id
      and m.user_id = auth.uid()
  )
);

drop policy if exists "tenant members can start support conversations" on public.eloogo_support_conversations;
create policy "tenant members can start support conversations"
on public.eloogo_support_conversations for insert to authenticated
with check (
  created_by = auth.uid()
  and exists (
    select 1 from public.tenant_members m
    where m.tenant_id = eloogo_support_conversations.tenant_id
      and m.user_id = auth.uid()
  )
);

drop policy if exists "platform admins can update support conversations" on public.eloogo_support_conversations;
create policy "platform admins can update support conversations"
on public.eloogo_support_conversations for update to authenticated
using (public.claim_platform_admin())
with check (public.claim_platform_admin());

drop policy if exists "support message participants can read" on public.eloogo_support_messages;
create policy "support message participants can read"
on public.eloogo_support_messages for select to authenticated
using (
  public.claim_platform_admin()
  or exists (
    select 1 from public.tenant_members m
    where m.tenant_id = eloogo_support_messages.tenant_id
      and m.user_id = auth.uid()
  )
);

drop policy if exists "participants can send support messages" on public.eloogo_support_messages;
create policy "participants can send support messages"
on public.eloogo_support_messages for insert to authenticated
with check (
  sender_id = auth.uid()
  and exists (
    select 1 from public.eloogo_support_conversations c
    where c.id = eloogo_support_messages.conversation_id
      and c.tenant_id = eloogo_support_messages.tenant_id
      and c.status = 'open'
      and (
        (eloogo_support_messages.sender_type = 'business' and exists (
          select 1 from public.tenant_members m
          where m.tenant_id = c.tenant_id and m.user_id = auth.uid()
        ))
        or (eloogo_support_messages.sender_type = 'eloogo' and public.claim_platform_admin())
      )
  )
);

create or replace function public.touch_eloogo_support_conversation()
returns trigger language plpgsql security definer set search_path = public
as $function$
begin
  update public.eloogo_support_conversations
     set last_message_at = new.created_at,
         last_message_preview = left(new.body, 140),
         updated_at = now()
   where id = new.conversation_id and tenant_id = new.tenant_id;
  return new;
end;
$function$;

drop trigger if exists eloogo_support_message_touch_thread on public.eloogo_support_messages;
create trigger eloogo_support_message_touch_thread
after insert on public.eloogo_support_messages
for each row execute function public.touch_eloogo_support_conversation();

grant select, insert on public.eloogo_support_conversations to authenticated;
grant update (status, updated_at) on public.eloogo_support_conversations to authenticated;
grant select, insert on public.eloogo_support_messages to authenticated;

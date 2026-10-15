-- Native ElooGo communications foundation.
-- This migration is additive and keeps visitor sessions server-only.

-- A cash-collection confirmation must never be callable with an anonymous JWT.
-- The function still verifies that the caller is the assigned driver or an authorized manager.
revoke execute on function public.driver_confirm_cash_payment(uuid) from public, anon;
grant execute on function public.driver_confirm_cash_payment(uuid) to authenticated, service_role;


-- Platform support agents are separate from platform administrators.
create or replace function public.admin_set_support(p_user uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = public
as $function$
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from auth.users where id = p_user) then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;

  if p_on then
    insert into public.user_roles(user_id, role)
    values (p_user, 'support')
    on conflict do nothing;
  else
    delete from public.user_roles where user_id = p_user and role = 'support';
  end if;

  perform public.platform_log(
    case when p_on then 'support.granted' else 'support.revoked' end,
    jsonb_build_object('user', p_user)
  );
end;
$function$;
revoke all on function public.admin_set_support(uuid, boolean) from public, anon;
grant execute on function public.admin_set_support(uuid, boolean) to authenticated;

create or replace function public.admin_users()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(u order by u.created_at desc)
    from (
      select au.id, au.email, au.created_at, au.last_sign_in_at, au.email_confirmed_at, au.banned_until,
        p.full_name,
        public.has_role(au.id, 'admin') as is_admin,
        public.has_role(au.id, 'support') as is_support,
        (select count(*) from public.tenant_members m where m.user_id = au.id) as tenants
      from auth.users au
      left join public.profiles p on p.id = au.id
      limit 1000
    ) u
  ), '[]'::jsonb);
end;
$function$;

-- Client API roles must never be able to truncate application tables or create triggers.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke truncate, references, trigger on tables from anon, authenticated;

-- Keep the existing ElooGo support module least-privileged.
revoke all on table public.eloogo_support_conversations from anon;
revoke all on table public.eloogo_support_messages from anon;
revoke delete, update, truncate, references, trigger on table public.eloogo_support_conversations from authenticated;
revoke delete, update, truncate, references, trigger on table public.eloogo_support_messages from authenticated;
grant select, insert on table public.eloogo_support_conversations to authenticated;
grant update (status, updated_at) on table public.eloogo_support_conversations to authenticated;
grant select, insert on table public.eloogo_support_messages to authenticated;

-- The existing platform role "support" can work on ElooGo support without becoming a platform admin.
create or replace function public.claim_platform_support()
returns boolean
language sql
stable
security definer
set search_path = public
as $function$
  select public.has_role(auth.uid(), 'admin')
      or public.has_role(auth.uid(), 'support');
$function$;

revoke all on function public.claim_platform_support() from public, anon;
grant execute on function public.claim_platform_support() to authenticated;

drop policy if exists "support conversation participants can read" on public.eloogo_support_conversations;
create policy "support conversation participants can read"
on public.eloogo_support_conversations for select to authenticated
using (
  public.claim_platform_support()
  or exists (
    select 1 from public.tenant_members m
    where m.tenant_id = eloogo_support_conversations.tenant_id
      and m.user_id = auth.uid()
  )
);

drop policy if exists "platform admins can update support conversations" on public.eloogo_support_conversations;
create policy "platform support can update support conversations"
on public.eloogo_support_conversations for update to authenticated
using (public.claim_platform_support())
with check (public.claim_platform_support());

drop policy if exists "support message participants can read" on public.eloogo_support_messages;
create policy "support message participants can read"
on public.eloogo_support_messages for select to authenticated
using (
  public.claim_platform_support()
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
        or (eloogo_support_messages.sender_type = 'eloogo' and public.claim_platform_support())
      )
  )
);

-- Per-tenant settings for the public-site chat widget. Public reads go through a server function.
create table if not exists public.tenant_chat_settings (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  widget_enabled boolean not null default false,
  welcome_message text not null default 'Bonjour ! Comment pouvons-nous vous aider ?'
    check (char_length(welcome_message) between 1 and 500),
  accent_color text not null default '#2563eb'
    check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  require_name boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.tenant_chat_settings enable row level security;
drop policy if exists "tenant members read chat settings" on public.tenant_chat_settings;
create policy "tenant members read chat settings"
on public.tenant_chat_settings for select to authenticated
using (public.is_tenant_member(tenant_id));
drop policy if exists "tenant admins manage chat settings" on public.tenant_chat_settings;
create policy "tenant admins manage chat settings"
on public.tenant_chat_settings for all to authenticated
using (public.has_tenant_permission(tenant_id, 'settings.manage'))
with check (public.has_tenant_permission(tenant_id, 'settings.manage'));
revoke all on table public.tenant_chat_settings from public, anon;
revoke update, delete on table public.tenant_chat_settings from authenticated;
grant select, insert on table public.tenant_chat_settings to authenticated;
grant update (widget_enabled, welcome_message, accent_color, require_name, updated_at)
  on table public.tenant_chat_settings to authenticated;

-- Visitor session secrets are represented only by a one-way hash in the database.
-- No anon/authenticated table grants or RLS policies are provided; server code uses service_role.
create table if not exists public.tenant_chat_visitors (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  display_name text check (display_name is null or char_length(display_name) <= 100),
  contact_email text check (contact_email is null or char_length(contact_email) <= 254),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  revoked_at timestamptz,
  unique (id, tenant_id)
);
create index if not exists tenant_chat_visitors_tenant_idx
  on public.tenant_chat_visitors(tenant_id, expires_at desc);
alter table public.tenant_chat_visitors enable row level security;
revoke all on table public.tenant_chat_visitors from public, anon, authenticated;
grant select (id, tenant_id, display_name, contact_email, created_at, last_seen_at, expires_at, revoked_at)
  on table public.tenant_chat_visitors to authenticated;
drop policy if exists "chat managers read visitor details" on public.tenant_chat_visitors;
create policy "chat managers read visitor details"
on public.tenant_chat_visitors for select to authenticated
using (public.has_tenant_permission(tenant_id, 'messages.manage'));
grant select, insert, update, delete on table public.tenant_chat_visitors to service_role;

create table if not exists public.tenant_chat_rate_limits (
  visitor_id uuid primary key,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  window_started_at timestamptz not null default now(),
  message_count integer not null default 0 check (message_count >= 0),
  foreign key (visitor_id, tenant_id)
    references public.tenant_chat_visitors(id, tenant_id) on delete cascade
);
alter table public.tenant_chat_rate_limits enable row level security;
revoke all on table public.tenant_chat_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.tenant_chat_rate_limits to service_role;

create table if not exists public.tenant_conversations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  type text not null check (type in ('internal_direct', 'internal_group', 'customer_chat')),
  title text check (title is null or char_length(title) <= 160),
  status text not null default 'open' check (status in ('open', 'pending', 'resolved')),
  created_by uuid references auth.users(id) on delete set null,
  visitor_id uuid,
  assigned_to uuid references auth.users(id) on delete set null,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, tenant_id),
  foreign key (visitor_id, tenant_id)
    references public.tenant_chat_visitors(id, tenant_id) on delete cascade,
  check ((type = 'customer_chat') = (visitor_id is not null))
);
create index if not exists tenant_conversations_tenant_recent_idx
  on public.tenant_conversations(tenant_id, last_message_at desc, id desc);
create index if not exists tenant_conversations_assigned_idx
  on public.tenant_conversations(tenant_id, assigned_to, status, last_message_at desc);

create table if not exists public.tenant_conversation_participants (
  conversation_id uuid not null,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  added_by uuid references auth.users(id) on delete set null,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (conversation_id, user_id),
  foreign key (conversation_id, tenant_id)
    references public.tenant_conversations(id, tenant_id) on delete cascade
);
create index if not exists tenant_conversation_participants_user_idx
  on public.tenant_conversation_participants(tenant_id, user_id, left_at, conversation_id);

create table if not exists public.tenant_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  sender_type text not null check (sender_type in ('member', 'visitor')),
  sender_id uuid references auth.users(id) on delete set null,
  visitor_id uuid,
  body text not null check (char_length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  foreign key (conversation_id, tenant_id)
    references public.tenant_conversations(id, tenant_id) on delete cascade,
  foreign key (visitor_id, tenant_id)
    references public.tenant_chat_visitors(id, tenant_id) on delete cascade,
  check (
    (sender_type = 'member' and visitor_id is null)
    or (sender_type = 'visitor' and sender_id is null and visitor_id is not null)
  ),
  unique (id, conversation_id, tenant_id)
);
create index if not exists tenant_messages_thread_idx
  on public.tenant_messages(conversation_id, tenant_id, created_at desc, id desc);
create index if not exists tenant_messages_tenant_recent_idx
  on public.tenant_messages(tenant_id, created_at desc);

-- A service-role handler is still required to validate visitor tokens, and the database
-- additionally ensures that a visitor can only write to the conversation bound to that visitor.
create or replace function public.validate_tenant_message_context()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_type text;
  v_visitor uuid;
begin
  select c.type, c.visitor_id into v_type, v_visitor
  from public.tenant_conversations c
  where c.id = new.conversation_id and c.tenant_id = new.tenant_id;

  if not found then
    raise exception 'conversation_not_found' using errcode = '23503';
  end if;

  if tg_op = 'INSERT' then
    new.created_at := now();
  end if;

  if new.sender_type = 'visitor' then
    if v_type <> 'customer_chat' or v_visitor is distinct from new.visitor_id then
      raise exception 'visitor_conversation_mismatch' using errcode = '42501';
    end if;
  elsif new.sender_type = 'member' then
    if new.sender_id is null or new.visitor_id is not null then
      raise exception 'invalid_member_sender' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$function$;
revoke all on function public.validate_tenant_message_context() from public, anon, authenticated;
drop trigger if exists tenant_messages_validate_context on public.tenant_messages;
create trigger tenant_messages_validate_context
before insert or update on public.tenant_messages
for each row execute function public.validate_tenant_message_context();

create or replace function public.touch_tenant_conversation_on_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  update public.tenant_conversations
     set last_message_at = greatest(last_message_at, new.created_at),
         updated_at = now()
   where id = new.conversation_id and tenant_id = new.tenant_id;
  return new;
end;
$function$;
revoke all on function public.touch_tenant_conversation_on_message() from public, anon, authenticated;
drop trigger if exists tenant_messages_touch_conversation on public.tenant_messages;
create trigger tenant_messages_touch_conversation
after insert on public.tenant_messages
for each row execute function public.touch_tenant_conversation_on_message();

create table if not exists public.tenant_message_reads (
  message_id uuid not null,
  conversation_id uuid not null,
  tenant_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (message_id, user_id),
  foreign key (message_id, conversation_id, tenant_id)
    references public.tenant_messages(id, conversation_id, tenant_id) on delete cascade,
  foreign key (conversation_id, tenant_id)
    references public.tenant_conversations(id, tenant_id) on delete cascade
);
create index if not exists tenant_message_reads_user_idx
  on public.tenant_message_reads(tenant_id, user_id, read_at desc);

alter table public.tenant_conversations enable row level security;
alter table public.tenant_conversation_participants enable row level security;
alter table public.tenant_messages enable row level security;
alter table public.tenant_message_reads enable row level security;

-- SECURITY DEFINER helper avoids recursive RLS evaluation when participant policies
-- need to inspect the same membership table. It returns only a boolean.
create or replace function public.is_active_conversation_participant(
  p_conversation_id uuid,
  p_tenant_id uuid,
  p_user_id uuid default auth.uid()
)
returns boolean
language sql
stable
security definer
set search_path = public
as $function$
  select exists (
    select 1
    from public.tenant_conversation_participants p
    where p.conversation_id = p_conversation_id
      and p.tenant_id = p_tenant_id
      and p.user_id = p_user_id
      and p.left_at is null
  );
$function$;
revoke all on function public.is_active_conversation_participant(uuid, uuid, uuid) from public, anon;
grant execute on function public.is_active_conversation_participant(uuid, uuid, uuid) to authenticated;

-- Conversation metadata is visible only to active participants for internal threads.
-- Customer-chat queues require the explicit messages.manage permission.
drop policy if exists "conversation participants read" on public.tenant_conversations;
create policy "conversation participants read"
on public.tenant_conversations for select to authenticated
using (
  public.is_tenant_member(tenant_id)
  and (
    (type = 'customer_chat' and public.has_tenant_permission(tenant_id, 'messages.manage'))
    or (type <> 'customer_chat' and public.is_active_conversation_participant(tenant_conversations.id, tenant_conversations.tenant_id, auth.uid()))
  )
);
drop policy if exists "members create internal conversations" on public.tenant_conversations;
create policy "members create internal conversations"
on public.tenant_conversations for insert to authenticated
with check (
  type in ('internal_direct', 'internal_group')
  and visitor_id is null
  and created_by = auth.uid()
  and public.is_tenant_member(tenant_id)
);
drop policy if exists "conversation managers update customer chat" on public.tenant_conversations;
create policy "conversation managers update customer chat"
on public.tenant_conversations for update to authenticated
using (
  type = 'customer_chat'
  and public.has_tenant_permission(tenant_id, 'messages.manage')
)
with check (
  type = 'customer_chat'
  and public.has_tenant_permission(tenant_id, 'messages.manage')
  and (
    assigned_to is null
    or exists (
      select 1 from public.tenant_members m
      where m.tenant_id = tenant_conversations.tenant_id
        and m.user_id = tenant_conversations.assigned_to
    )
  )
);

drop policy if exists "conversation participants read membership" on public.tenant_conversation_participants;
create policy "conversation participants read membership"
on public.tenant_conversation_participants for select to authenticated
using (
  public.is_tenant_member(tenant_id)
  and public.is_active_conversation_participant(conversation_id, tenant_id, auth.uid())
);
drop policy if exists "conversation creators add tenant participants" on public.tenant_conversation_participants;
create policy "conversation creators add tenant participants"
on public.tenant_conversation_participants for insert to authenticated
with check (
  public.is_tenant_member(tenant_id)
  and exists (
    select 1 from public.tenant_members target
    where target.tenant_id = tenant_conversation_participants.tenant_id
      and target.user_id = tenant_conversation_participants.user_id
  )
  and exists (
    select 1 from public.tenant_conversations c
    where c.id = tenant_conversation_participants.conversation_id
      and c.tenant_id = tenant_conversation_participants.tenant_id
      and c.type = 'internal_group'
      and (
        c.created_by = auth.uid()
        or public.has_tenant_permission(c.tenant_id, 'team.manage')
      )
  )
);
drop policy if exists "participants leave or managers remove" on public.tenant_conversation_participants;
create policy "participants leave or managers remove"
on public.tenant_conversation_participants for update to authenticated
using (
  user_id = auth.uid()
  or public.has_tenant_permission(tenant_id, 'team.manage')
  or exists (
    select 1 from public.tenant_conversations c
    where c.id = tenant_conversation_participants.conversation_id
      and c.tenant_id = tenant_conversation_participants.tenant_id
      and c.type = 'internal_group'
      and c.created_by = auth.uid()
  )
)
with check (
  public.is_tenant_member(tenant_id)
  and (left_at is not null
    or public.has_tenant_permission(tenant_id, 'team.manage')
    or exists (
      select 1 from public.tenant_conversations c
      where c.id = tenant_conversation_participants.conversation_id
        and c.tenant_id = tenant_conversation_participants.tenant_id
        and c.type = 'internal_group'
        and c.created_by = auth.uid()
    ))
);

drop policy if exists "message participants read" on public.tenant_messages;
create policy "message participants read"
on public.tenant_messages for select to authenticated
using (
  public.is_tenant_member(tenant_id)
  and exists (
    select 1 from public.tenant_conversations c
    where c.id = tenant_messages.conversation_id
      and c.tenant_id = tenant_messages.tenant_id
      and (
        (c.type = 'customer_chat' and public.has_tenant_permission(c.tenant_id, 'messages.manage'))
        or (c.type <> 'customer_chat' and public.is_active_conversation_participant(c.id, c.tenant_id, auth.uid()))
      )
  )
);
drop policy if exists "members send authorized messages" on public.tenant_messages;
create policy "members send authorized messages"
on public.tenant_messages for insert to authenticated
with check (
  sender_type = 'member'
  and sender_id = auth.uid()
  and visitor_id is null
  and public.is_tenant_member(tenant_id)
  and exists (
    select 1 from public.tenant_conversations c
    where c.id = tenant_messages.conversation_id
      and c.tenant_id = tenant_messages.tenant_id
      and c.status <> 'resolved'
      and (
        (c.type = 'customer_chat' and public.has_tenant_permission(c.tenant_id, 'messages.manage'))
        or (c.type <> 'customer_chat' and public.is_active_conversation_participant(c.id, c.tenant_id, auth.uid()))
      )
  )
);
drop policy if exists "members edit own recent messages" on public.tenant_messages;
create policy "members edit own recent messages"
on public.tenant_messages for update to authenticated
using (
  sender_type = 'member' and sender_id = auth.uid()
  and created_at > now() - interval '15 minutes'
  and public.is_active_conversation_participant(tenant_messages.conversation_id, tenant_messages.tenant_id, auth.uid())
)
with check (
  sender_type = 'member' and sender_id = auth.uid()
  and created_at > now() - interval '15 minutes'
);

drop policy if exists "message reads self" on public.tenant_message_reads;
create policy "message reads self"
on public.tenant_message_reads for select to authenticated
using (
  user_id = auth.uid()
  and public.is_tenant_member(tenant_id)
  and public.is_active_conversation_participant(tenant_message_reads.conversation_id, tenant_message_reads.tenant_id, auth.uid())
);
drop policy if exists "members mark messages read" on public.tenant_message_reads;
create policy "members mark messages read"
on public.tenant_message_reads for insert to authenticated
with check (
  user_id = auth.uid()
  and public.is_tenant_member(tenant_id)
  and exists (
    select 1 from public.tenant_conversations c
    where c.id = tenant_message_reads.conversation_id
      and c.tenant_id = tenant_message_reads.tenant_id
      and (
        (c.type = 'customer_chat' and public.has_tenant_permission(c.tenant_id, 'messages.manage'))
        or (c.type <> 'customer_chat' and public.is_active_conversation_participant(c.id, c.tenant_id, auth.uid()))
      )
  )
);

-- Only tenant members who already have relevant business access receive messaging permissions.
insert into public.role_permissions(sector, role, permission)
select distinct rp.sector, rp.role, perm.permission
from public.role_permissions rp
cross join (values ('messages.view'), ('messages.send')) as perm(permission)
where rp.permission = 'dashboard.view'
  and rp.role <> 'driver'
  and not exists (
    select 1 from public.role_permissions existing
    where existing.sector = rp.sector and existing.role = rp.role
      and existing.permission = perm.permission
  );

insert into public.role_permissions(sector, role, permission)
select distinct rp.sector, rp.role, 'messages.manage'
from public.role_permissions rp
where rp.permission in ('settings.manage', 'team.manage', 'customers.view', 'rec.client', 'rec.lead', 'rec.booking', 'rec.appointment', 'rec.patient')
  and not exists (
    select 1 from public.role_permissions existing
    where existing.sector = rp.sector and existing.role = rp.role
      and existing.permission = 'messages.manage'
  );

-- Atomic per-visitor rate limit: eight messages per rolling minute.
create or replace function public.consume_tenant_chat_rate_limit(
  p_visitor_id uuid,
  p_tenant_id uuid,
  p_limit integer default 8
)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_count integer;
begin
  if p_limit < 1 or p_limit > 20 then
    raise exception 'invalid_rate_limit' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.tenant_chat_visitors v
    where v.id = p_visitor_id and v.tenant_id = p_tenant_id
      and v.expires_at > now() and v.revoked_at is null
  ) then
    return false;
  end if;

  insert into public.tenant_chat_rate_limits(visitor_id, tenant_id, window_started_at, message_count)
  values (p_visitor_id, p_tenant_id, now(), 1)
  on conflict (visitor_id) do update
    set tenant_id = excluded.tenant_id,
        window_started_at = case
          when public.tenant_chat_rate_limits.window_started_at <= now() - interval '1 minute' then now()
          else public.tenant_chat_rate_limits.window_started_at
        end,
        message_count = case
          when public.tenant_chat_rate_limits.window_started_at <= now() - interval '1 minute' then 1
          else public.tenant_chat_rate_limits.message_count + 1
        end
  returning message_count into v_count;

  return v_count <= p_limit;
end;
$function$;
revoke all on function public.consume_tenant_chat_rate_limit(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.consume_tenant_chat_rate_limit(uuid, uuid, integer) to service_role;

-- Create a conversation and its initial participant set atomically.
create or replace function public.create_internal_conversation(
  p_tenant_id uuid,
  p_type text,
  p_title text,
  p_participant_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_user uuid := auth.uid();
  v_conversation uuid;
  v_other_count integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_type not in ('internal_direct', 'internal_group') then
    raise exception 'invalid_conversation_type' using errcode = '22023';
  end if;
  if not public.is_tenant_member(p_tenant_id)
     or not public.has_tenant_permission(p_tenant_id, 'messages.send') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_participant_ids is null or cardinality(p_participant_ids) > 49 then
    raise exception 'invalid_participants' using errcode = '22023';
  end if;

  select count(distinct u) into v_other_count
  from unnest(p_participant_ids) as u
  where u is not null and u <> v_user;

  if p_type = 'internal_direct' and v_other_count <> 1 then
    raise exception 'direct_conversation_requires_one_other_member' using errcode = '22023';
  end if;
  if p_type = 'internal_group' and v_other_count < 2 then
    raise exception 'group_conversation_requires_two_other_members' using errcode = '22023';
  end if;

  if exists (
    select 1 from (
      select distinct unnest(p_participant_ids) as user_id
    ) requested
    where not exists (
      select 1 from public.tenant_members m
      where m.tenant_id = p_tenant_id and m.user_id = requested.user_id
    )
  ) then
    raise exception 'participant_not_in_tenant' using errcode = '42501';
  end if;

  insert into public.tenant_conversations(tenant_id, type, title, created_by)
  values (
    p_tenant_id,
    p_type,
    case when p_type = 'internal_direct' then null else nullif(trim(coalesce(p_title, '')), '') end,
    v_user
  )
  returning id into v_conversation;

  insert into public.tenant_conversation_participants(conversation_id, tenant_id, user_id, added_by)
  select v_conversation, p_tenant_id, members.user_id, v_user
  from (
    select distinct unnest(coalesce(p_participant_ids, array[]::uuid[]) || array[v_user]) as user_id
  ) members;

  return v_conversation;
end;
$function$;
revoke all on function public.create_internal_conversation(uuid, text, text, uuid[]) from public, anon;
grant execute on function public.create_internal_conversation(uuid, text, text, uuid[]) to authenticated;

-- Least privilege: clients may not delete, truncate, or trigger on native message tables.
revoke all on table public.tenant_chat_settings from anon;
revoke all on table public.tenant_chat_visitors from public, anon, authenticated;
revoke all on table public.tenant_conversations from public, anon;
revoke insert, update, delete on table public.tenant_conversations from authenticated;
revoke all on table public.tenant_conversation_participants from public, anon;
revoke update, delete on table public.tenant_conversation_participants from authenticated;
revoke all on table public.tenant_messages from public, anon;
revoke update, delete on table public.tenant_messages from authenticated;
revoke all on table public.tenant_message_reads from public, anon;
revoke update, delete on table public.tenant_message_reads from authenticated;

grant select on table public.tenant_conversations to authenticated;
grant update (status, title, assigned_to, updated_at) on table public.tenant_conversations to authenticated;
grant select, insert, update (left_at) on table public.tenant_conversation_participants to authenticated;
grant select, insert, update (body, edited_at, deleted_at) on table public.tenant_messages to authenticated;
grant select, insert on table public.tenant_message_reads to authenticated;
grant select, insert, update, delete on table public.tenant_chat_visitors to service_role;

-- Publish message tables to Supabase Realtime only if not already registered.
do $block$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tenant_conversations'
    ) then
      alter publication supabase_realtime add table public.tenant_conversations;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tenant_messages'
    ) then
      alter publication supabase_realtime add table public.tenant_messages;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tenant_message_reads'
    ) then
      alter publication supabase_realtime add table public.tenant_message_reads;
    end if;
  end if;
end
$block$;

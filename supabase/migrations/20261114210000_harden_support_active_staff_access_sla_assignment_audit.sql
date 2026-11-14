-- Harden ElooGo support access and add server-owned assignment/SLA audit metadata.
create or replace function public.claim_platform_support()
returns boolean language sql stable security definer
set search_path = pg_catalog, public
as $function$
  select auth.uid() is not null and (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or exists (
      select 1 from public.platform_staff ps
      where ps.user_id = auth.uid() and ps.active = true
        and ('support.manage' = any(ps.permissions)
          or 'support' = any(ps.departments) or 'product' = any(ps.departments))
    )
  );
$function$;
revoke all on function public.claim_platform_support() from public, anon;
grant execute on function public.claim_platform_support() to authenticated;

create table if not exists public.eloogo_support_assignment_events (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.eloogo_support_conversations(id) on delete cascade,
  tenant_id uuid not null,
  actor_id uuid references auth.users(id) on delete set null,
  previous_assignee uuid references auth.users(id) on delete set null,
  new_assignee uuid references auth.users(id) on delete set null,
  previous_status text,
  new_status text,
  event_type text not null check (event_type in ('assigned','unassigned','status_changed')),
  created_at timestamptz not null default now()
);
create index if not exists eloogo_support_assignment_events_conversation_idx
  on public.eloogo_support_assignment_events(conversation_id, created_at desc);
alter table public.eloogo_support_assignment_events enable row level security;
revoke all on public.eloogo_support_assignment_events from public, anon, authenticated;
grant select on public.eloogo_support_assignment_events to authenticated;
drop policy if exists "active support reads assignment history" on public.eloogo_support_assignment_events;
create policy "active support reads assignment history"
  on public.eloogo_support_assignment_events for select to authenticated
  using (public.claim_platform_support());

create or replace function public.audit_eloogo_support_assignment()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public, auth
as $function$
begin
  if new.assigned_to is not null and not (
    public.has_role(new.assigned_to, 'admin'::public.app_role)
    or exists (select 1 from public.platform_staff ps
      where ps.user_id = new.assigned_to and ps.active = true
        and ('support.manage' = any(ps.permissions)
          or 'support' = any(ps.departments) or 'product' = any(ps.departments)))
  ) then
    raise exception 'assignee_must_be_active_support_staff' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' then
    if new.assigned_to is not null then
      insert into public.eloogo_support_assignment_events
        (conversation_id,tenant_id,actor_id,new_assignee,new_status,event_type)
      values (new.id,new.tenant_id,auth.uid(),new.assigned_to,new.status,'assigned');
    end if;
  elsif old.assigned_to is distinct from new.assigned_to then
    insert into public.eloogo_support_assignment_events
      (conversation_id,tenant_id,actor_id,previous_assignee,new_assignee,previous_status,new_status,event_type)
    values (new.id,new.tenant_id,auth.uid(),old.assigned_to,new.assigned_to,old.status,new.status,
      case when new.assigned_to is null then 'unassigned' else 'assigned' end);
  elsif old.status is distinct from new.status then
    insert into public.eloogo_support_assignment_events
      (conversation_id,tenant_id,actor_id,previous_assignee,new_assignee,previous_status,new_status,event_type)
    values (new.id,new.tenant_id,auth.uid(),old.assigned_to,new.assigned_to,old.status,new.status,'status_changed');
  end if;
  return new;
end;
$function$;
revoke all on function public.audit_eloogo_support_assignment() from public, anon, authenticated;
drop trigger if exists eloogo_support_assignment_audit on public.eloogo_support_conversations;
create trigger eloogo_support_assignment_audit
  before insert or update of assigned_to, status on public.eloogo_support_conversations
  for each row execute function public.audit_eloogo_support_assignment();

alter table public.eloogo_support_conversations
  add column if not exists first_response_at timestamptz,
  add column if not exists first_response_due_at timestamptz,
  add column if not exists resolution_due_at timestamptz;

create or replace function public.set_eloogo_support_sla()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public
as $function$
declare v_first_response_minutes integer; v_resolution_minutes integer;
begin
  if tg_op = 'INSERT' or old.priority is distinct from new.priority then
    case lower(coalesce(new.priority, 'normal'))
      when 'urgent' then v_first_response_minutes := 60; v_resolution_minutes := 240;
      when 'high' then v_first_response_minutes := 120; v_resolution_minutes := 480;
      when 'low' then v_first_response_minutes := 480; v_resolution_minutes := 4320;
      else v_first_response_minutes := 240; v_resolution_minutes := 1440;
    end case;
    if new.first_response_at is null then
      new.first_response_due_at := coalesce(new.created_at, now()) + make_interval(mins => v_first_response_minutes);
    end if;
    if new.status <> 'resolved' then
      new.resolution_due_at := coalesce(new.created_at, now()) + make_interval(mins => v_resolution_minutes);
    end if;
  end if;
  return new;
end;
$function$;
revoke all on function public.set_eloogo_support_sla() from public, anon, authenticated;
drop trigger if exists eloogo_support_sla_deadlines on public.eloogo_support_conversations;
create trigger eloogo_support_sla_deadlines
  before insert or update of priority on public.eloogo_support_conversations
  for each row execute function public.set_eloogo_support_sla();

create or replace function public.capture_eloogo_support_first_response()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public
as $function$
begin
  if new.sender_type = 'eloogo' then
    update public.eloogo_support_conversations
      set first_response_at = coalesce(first_response_at, new.created_at), updated_at = now()
      where id = new.conversation_id and tenant_id = new.tenant_id and first_response_at is null;
  end if;
  return new;
end;
$function$;
revoke all on function public.capture_eloogo_support_first_response() from public, anon, authenticated;
drop trigger if exists eloogo_support_first_response_capture on public.eloogo_support_messages;
create trigger eloogo_support_first_response_capture
  after insert on public.eloogo_support_messages
  for each row execute function public.capture_eloogo_support_first_response();

drop policy if exists "platform support reads public support conversations" on public.eloogo_public_support_conversations;
create policy "platform support reads public support conversations"
  on public.eloogo_public_support_conversations for select to authenticated
  using (public.claim_platform_support());
drop policy if exists "platform support updates public support conversations" on public.eloogo_public_support_conversations;
create policy "platform support updates public support conversations"
  on public.eloogo_public_support_conversations for update to authenticated
  using (public.claim_platform_support()) with check (public.claim_platform_support());
drop policy if exists "platform support reads public support messages" on public.eloogo_public_support_messages;
create policy "platform support reads public support messages"
  on public.eloogo_public_support_messages for select to authenticated
  using (public.claim_platform_support());
drop policy if exists "platform support replies to public support messages" on public.eloogo_public_support_messages;
create policy "platform support replies to public support messages"
  on public.eloogo_public_support_messages for insert to authenticated
  with check (sender_type = 'eloogo' and sender_id = auth.uid() and public.claim_platform_support());

drop policy if exists "platform support can start support conversations" on public.eloogo_support_conversations;
create policy "platform support can start support conversations"
  on public.eloogo_support_conversations for insert to authenticated
  with check (public.claim_platform_support()
    or (created_by = auth.uid() and public.is_support_tenant_owner(tenant_id)));
drop policy if exists "support conversation participants can read" on public.eloogo_support_conversations;
create policy "support conversation participants can read"
  on public.eloogo_support_conversations for select to authenticated
  using (public.claim_platform_support() or public.is_support_tenant_owner(tenant_id));
drop policy if exists "platform support can update support conversations" on public.eloogo_support_conversations;
create policy "platform support can update support conversations"
  on public.eloogo_support_conversations for update to authenticated
  using (public.claim_platform_support()) with check (public.claim_platform_support());

drop policy if exists "support message participants can read" on public.eloogo_support_messages;
create policy "support message participants can read"
  on public.eloogo_support_messages for select to authenticated
  using (public.claim_platform_support() or public.is_support_tenant_owner(tenant_id));
drop policy if exists "participants can send support messages" on public.eloogo_support_messages;
create policy "participants can send support messages"
  on public.eloogo_support_messages for insert to authenticated
  with check (sender_id = auth.uid() and exists (
    select 1 from public.eloogo_support_conversations c
    where c.id = eloogo_support_messages.conversation_id
      and c.tenant_id = eloogo_support_messages.tenant_id
      and c.status = any(array['open','in_progress','waiting']::text[])
      and ((eloogo_support_messages.sender_type = 'business' and public.is_support_tenant_owner(c.tenant_id))
        or (eloogo_support_messages.sender_type = 'eloogo' and public.claim_platform_support()))
  ));

drop policy if exists "platform support reads internal notes" on public.eloogo_support_notes;
create policy "platform support reads internal notes"
  on public.eloogo_support_notes for select to authenticated
  using (public.claim_platform_support() and exists (
    select 1 from public.eloogo_support_conversations c
    where c.id = eloogo_support_notes.conversation_id and c.tenant_id = eloogo_support_notes.tenant_id));
drop policy if exists "platform support writes internal notes" on public.eloogo_support_notes;
create policy "platform support writes internal notes"
  on public.eloogo_support_notes for insert to authenticated
  with check (author_id = auth.uid() and public.claim_platform_support() and exists (
    select 1 from public.eloogo_support_conversations c
    where c.id = eloogo_support_notes.conversation_id and c.tenant_id = eloogo_support_notes.tenant_id));

drop function if exists public.list_platform_support_agents();
create function public.list_platform_support_agents()
returns table (user_id uuid, display_name text, email text, role text, professional_title text, avatar_url text)
language plpgsql stable security definer
set search_path = pg_catalog, public, auth
as $function$
begin
  if not public.claim_platform_support() then raise exception 'forbidden' using errcode='42501'; end if;
  return query
  select u.id,
    coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'),''),nullif(btrim(u.raw_user_meta_data->>'name'),''),nullif(split_part(coalesce(u.email,''),'@',1),''),'Agent ElooGo')::text,
    coalesce(u.email,'')::text,
    coalesce(nullif(s.department,''),case when public.has_role(u.id,'admin'::public.app_role) then 'admin' else 'support' end)::text,
    coalesce(nullif(btrim(s.email_title),''),(select nullif(btrim(email_default_title),'') from public.platform_settings where id=1),'Équipe ElooGo')::text,
    coalesce(nullif(btrim(u.raw_user_meta_data->>'avatar_url'),''),nullif(btrim(u.raw_user_meta_data->>'picture'),''))::text
  from auth.users u
  left join public.platform_staff s on s.user_id=u.id and s.active=true
  where public.has_role(u.id,'admin'::public.app_role)
    or (s.user_id is not null and ('support.manage'=any(s.permissions)
      or 'support'=any(s.departments) or 'product'=any(s.departments)))
  order by case when s.department='product' then 0 when public.has_role(u.id,'admin'::public.app_role) then 2 else 1 end,
    coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'),''),u.email,u.id::text);
end;
$function$;
revoke all on function public.list_platform_support_agents() from public, anon;
grant execute on function public.list_platform_support_agents() to authenticated;
comment on function public.claim_platform_support() is
  'Support access requires an active platform_staff membership with support/product permissions; admin access is preserved.';


-- Backfill SLA deadlines for conversations that predate the SLA columns.
update public.eloogo_support_conversations c
set first_response_at = coalesce(c.first_response_at, (
      select min(m.created_at) from public.eloogo_support_messages m
      where m.conversation_id = c.id and m.sender_type = 'eloogo'
    )),
    first_response_due_at = case
      when coalesce(c.first_response_at, (
        select min(m.created_at) from public.eloogo_support_messages m
        where m.conversation_id = c.id and m.sender_type = 'eloogo'
      )) is null
      then coalesce(c.created_at, now()) + make_interval(mins => case lower(coalesce(c.priority,'normal'))
        when 'urgent' then 60 when 'high' then 120 when 'low' then 480 else 240 end)
      else c.first_response_due_at end,
    resolution_due_at = case when c.status = 'resolved' then c.resolution_due_at
      else coalesce(c.resolution_due_at, coalesce(c.created_at,now()) + make_interval(mins => case lower(coalesce(c.priority,'normal'))
        when 'urgent' then 240 when 'high' then 480 when 'low' then 4320 else 1440 end))
    end
where c.first_response_due_at is null or c.resolution_due_at is null
   or (c.first_response_at is null and exists (
     select 1 from public.eloogo_support_messages m
     where m.conversation_id = c.id and m.sender_type = 'eloogo'
   ));

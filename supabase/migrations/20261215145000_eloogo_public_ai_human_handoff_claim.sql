alter table public.eloogo_public_support_conversations
  add column if not exists assigned_to uuid references auth.users(id) on delete set null,
  add column if not exists assigned_department text,
  add column if not exists handoff_requested_at timestamptz,
  add column if not exists claimed_at timestamptz,
  add column if not exists closed_at timestamptz,
  add column if not exists closed_by text;

create index if not exists eloogo_public_support_assignee_idx
  on public.eloogo_public_support_conversations (assigned_to, status, last_message_at desc);

create or replace function public.claim_eloogo_public_support_conversation(
  p_conversation_id uuid,
  p_department text default null
) returns table(claimed boolean, current_assignee uuid, current_department text)
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_department text := nullif(left(btrim(coalesce(p_department, '')), 80), '');
begin
  if v_user is null or not public.claim_platform_support() then
    raise exception 'support_access_required' using errcode = '42501';
  end if;
  if not (
    public.has_role(v_user, 'admin'::public.app_role)
    or exists (select 1 from public.platform_staff ps
      where ps.user_id = v_user and ps.active
        and ('support.manage' = any(ps.permissions) or 'support' = any(ps.departments))
    )
  ) then raise exception 'active_support_agent_required' using errcode = '42501'; end if;

  update public.eloogo_public_support_conversations c
     set assigned_to = v_user, assigned_department = coalesce(v_department, 'support'),
         claimed_at = now(), status = 'in_progress', updated_at = now()
   where c.id = p_conversation_id and c.status <> 'resolved' and c.assigned_to is null
   returning c.id into v_id;

  if v_id is null then
    return query select false, c.assigned_to, c.assigned_department
      from public.eloogo_public_support_conversations c where c.id = p_conversation_id;
    return;
  end if;

  insert into public.eloogo_public_support_messages (conversation_id, sender_type, sender_id, body)
  values (v_id, 'eloogo', v_user, 'Bonjour, je rejoins votre conversation et prends personnellement en charge votre demande.');
  return query select true, v_user, coalesce(v_department, 'support');
end;
$function$;

revoke all on function public.claim_eloogo_public_support_conversation(uuid, text) from public, anon;
grant execute on function public.claim_eloogo_public_support_conversation(uuid, text) to authenticated;

create or replace function public.notify_public_support_agent_claim()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public
as $function$
declare v_name text; v_recipient record;
begin
  if old.assigned_to is not null or new.assigned_to is null or new.assigned_to is not distinct from old.assigned_to then return new; end if;
  select visitor_name into v_name from public.eloogo_public_support_conversations where id = new.id;
  for v_recipient in
    select distinct recipients.user_id from (
      select ur.user_id from public.user_roles ur where ur.role::text = 'admin'
      union
      select ps.user_id from public.platform_staff ps where ps.active = true
        and ('support.manage' = any(ps.permissions) or 'support' = any(ps.departments))
    ) recipients
    left join public.platform_notification_preferences pref on pref.user_id = recipients.user_id
    where recipients.user_id <> new.assigned_to and coalesce(pref.in_app_enabled, true)
  loop
    insert into public.platform_notifications(user_id,event_key,title,body,action_url)
    values (v_recipient.user_id,'platform.public.claimed','Conversation prise en charge',
      left(coalesce(v_name,'Visiteur') || ' · Un agent a rejoint cette conversation.',400),
      '/admin?conversation=' || new.id::text);
  end loop;
  return new;
end;
$function$;

revoke all on function public.notify_public_support_agent_claim() from public, anon, authenticated;
drop trigger if exists platform_public_support_agent_claimed on public.eloogo_public_support_conversations;
create trigger platform_public_support_agent_claimed after update of assigned_to
  on public.eloogo_public_support_conversations for each row
  execute function public.notify_public_support_agent_claim();

comment on column public.eloogo_public_support_conversations.assigned_to is
  'Single active agent who atomically claimed the public visitor conversation.';
comment on column public.eloogo_public_support_conversations.assigned_department is
  'Support department selected by the assigned agent.';

-- Professional, responsive message presentation for every existing and future ElooGo support conversation.
-- Preserve existing message rows; the shared renderer formats historical messages automatically.
drop function if exists public.list_platform_support_agents();
create function public.list_platform_support_agents()
returns table (
  user_id uuid,
  display_name text,
  email text,
  role text,
  avatar_url text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $function$
begin
  if auth.uid() is null or not exists (
    select 1 from public.user_roles r
    where r.user_id = auth.uid() and r.role::text in ('admin', 'support')
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
  select
    u.id,
    coalesce(
      nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
      nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
      'Agent ElooGo'
    )::text,
    coalesce(u.email, '')::text,
    r.role::text,
    coalesce(
      nullif(btrim(u.raw_user_meta_data ->> 'avatar_url'), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'picture'), '')
    )::text
  from auth.users u
  join public.user_roles r on r.user_id = u.id
  where r.role::text in ('admin', 'support')
  order by
    case r.role::text when 'support' then 0 else 1 end,
    coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), u.email, u.id::text);
end;
$function$;

revoke all on function public.list_platform_support_agents() from public, anon;
grant execute on function public.list_platform_support_agents() to authenticated;
comment on function public.list_platform_support_agents() is
  'Lists minimal assignment and display details for platform support agents; requires an authenticated admin or support role.';

do $realtime$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public'
      and tablename = 'eloogo_support_messages'
  ) then
    alter publication supabase_realtime add table public.eloogo_support_messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public'
      and tablename = 'eloogo_support_conversations'
  ) then
    alter publication supabase_realtime add table public.eloogo_support_conversations;
  end if;
end
$realtime$;

-- Resolve historical reply authors for a participant without exposing the full auth.users table.
create or replace function public.get_eloogo_support_message_profiles(p_conversation_id uuid)
returns table (user_id uuid, display_name text, avatar_url text, role text)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $function$
begin
  if auth.uid() is null or not exists (
    select 1
    from public.eloogo_support_conversations c
    where c.id = p_conversation_id
      and (
        exists (select 1 from public.tenant_members m where m.tenant_id = c.tenant_id and m.user_id = auth.uid())
        or exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role::text in ('admin', 'support'))
      )
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
  select distinct u.id,
    coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
             nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
             nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
             'Équipe support ElooGo')::text,
    coalesce(nullif(btrim(u.raw_user_meta_data ->> 'avatar_url'), ''),
             nullif(btrim(u.raw_user_meta_data ->> 'picture'), ''))::text,
    r.role::text
  from public.eloogo_support_messages msg
  join auth.users u on u.id = msg.sender_id
  left join public.user_roles r on r.user_id = u.id and r.role::text in ('admin', 'support')
  where msg.conversation_id = p_conversation_id
    and msg.sender_type = 'eloogo';
end;
$function$;
revoke all on function public.get_eloogo_support_message_profiles(uuid) from public, anon;
grant execute on function public.get_eloogo_support_message_profiles(uuid) to authenticated;
comment on function public.get_eloogo_support_message_profiles(uuid) is
  'Returns minimal identities of ElooGo support message authors for authorized conversation participants only.';

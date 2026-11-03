-- Make the configured ElooGo platform title the single source of truth
-- for every support conversation identity shown in the application.
drop function if exists public.list_platform_support_agents();

create function public.list_platform_support_agents()
returns table (
  user_id uuid,
  display_name text,
  email text,
  role text,
  professional_title text,
  avatar_url text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $function$
begin
  if auth.uid() is null or not exists (
    select 1
    from public.user_roles r
    where r.user_id = auth.uid()
      and r.role::text in ('admin', 'support')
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
    coalesce((select nullif(btrim(email_default_title), '') from public.platform_settings where id = 1), 'Équipe ElooGo')::text,
    coalesce(nullif(btrim(u.raw_user_meta_data ->> 'avatar_url'), ''), nullif(btrim(u.raw_user_meta_data ->> 'picture'), ''))::text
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
  'Lists platform support agents and the single official ElooGo professional title; requires an authenticated admin or support role.';

-- Per-agent identity is display data only; authorization remains based on platform roles and permissions.
drop function if exists public.list_platform_support_agents();
create function public.list_platform_support_agents()
returns table (
  user_id uuid,
  display_name text,
  email text,
  role text,
  professional_title text,
  avatar_url text,
  email_signoff text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $function$
begin
  if auth.uid() is null or not public.claim_platform_support() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
  select
    u.id,
    coalesce(
      nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
      nullif(btrim(s.display_name), ''),
      nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
      'Agent ElooGo'
    )::text,
    coalesce(u.email, '')::text,
    coalesce(nullif(s.department, ''), case when public.has_role(u.id, 'admin'::public.app_role) then 'admin' else 'support' end)::text,
    coalesce(
      nullif(btrim(u.raw_user_meta_data ->> 'professional_title'), ''),
      nullif(btrim(s.email_title), ''),
      (select nullif(btrim(email_default_title), '') from public.platform_settings where id = 1),
      'Équipe ElooGo'
    )::text,
    coalesce(
      nullif(btrim(u.raw_user_meta_data ->> 'avatar_url'), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'picture'), '')
    )::text,
    coalesce(
      nullif(btrim(u.raw_user_meta_data ->> 'email_signoff'), ''),
      nullif(btrim(s.email_signoff), ''),
      (select nullif(btrim(email_default_signoff), '') from public.platform_settings where id = 1),
      'Cordialement,'
    )::text
  from auth.users u
  left join public.platform_staff s on s.user_id = u.id and s.active = true
  where public.has_role(u.id, 'admin'::public.app_role)
     or (s.user_id is not null and (
       'support.manage' = any(s.permissions)
       or s.department in ('support', 'product')
       or 'support' = any(s.departments)
       or 'product' = any(s.departments)
     ))
  order by
    case when s.department = 'product' then 0 when public.has_role(u.id, 'admin'::public.app_role) then 2 else 1 end,
    coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), u.email, u.id::text);
end;
$function$;

revoke all on function public.list_platform_support_agents() from public, anon;
grant execute on function public.list_platform_support_agents() to authenticated;
comment on function public.list_platform_support_agents() is
  'Lists active platform support agents with per-user display identity and professional signature; authorization is checked independently from user-editable profile metadata.';

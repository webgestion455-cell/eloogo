-- Expand platform staff to include technical/product specialists in the support workflow.
alter table public.platform_staff
  drop constraint if exists platform_staff_departments_allowed;
alter table public.platform_staff
  add constraint platform_staff_departments_allowed
  check (
    departments <@ array['support','recruitment','finance','operations','product']::text[]
    and cardinality(departments) between 1 and 5
  );

create or replace function public.admin_update_platform_staff_multi(
  p_user uuid,
  p_departments text[],
  p_active boolean default true
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  v_departments text[];
  v_permissions text[];
begin
  if auth.uid() is null or not public.has_role(auth.uid(),'admin') then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_user is null or not exists(select 1 from auth.users where id=p_user) then
    raise exception 'user_not_found' using errcode='P0002';
  end if;
  if p_user=auth.uid() then
    raise exception 'cannot_change_own_staff_access' using errcode='22023';
  end if;

  select coalesce(array_agg(distinct d order by d),'{}'::text[])
    into v_departments
  from unnest(coalesce(p_departments,'{}'::text[])) d;

  if cardinality(v_departments)<1
    or not (v_departments <@ array['support','recruitment','finance','operations','product']::text[]) then
    raise exception 'invalid_department' using errcode='22023';
  end if;

  select coalesce(array_agg(distinct perm order by perm),'{}'::text[])
    into v_permissions
  from unnest(v_departments) d
  cross join lateral unnest(
    case d
      when 'support' then array['support.manage']::text[]
      when 'product' then array['support.manage','product.manage']::text[]
      when 'recruitment' then array['opportunities.manage']::text[]
      when 'finance' then array['finance.view']::text[]
      when 'operations' then array['operations.view']::text[]
      else '{}'::text[]
    end
  ) perm;

  insert into public.platform_staff(user_id,department,departments,permissions,active,updated_at)
  values(p_user,v_departments[1],v_departments,v_permissions,coalesce(p_active,true),now())
  on conflict(user_id) do update
    set department=excluded.department,
        departments=excluded.departments,
        permissions=excluded.permissions,
        active=excluded.active,
        updated_at=now();

  if ('support'=any(v_departments) or 'product'=any(v_departments)) and coalesce(p_active,true) then
    insert into public.user_roles(user_id,role) values(p_user,'support') on conflict do nothing;
  else
    delete from public.user_roles where user_id=p_user and role::text='support';
  end if;

  perform public.platform_log('platform_staff.updated',jsonb_build_object(
    'departments',v_departments,'active',coalesce(p_active,true),'permissions',v_permissions
  ));
  return true;
end;
$function$;
revoke all on function public.admin_update_platform_staff_multi(uuid,text[],boolean) from public, anon;
grant execute on function public.admin_update_platform_staff_multi(uuid,text[],boolean) to authenticated;

create or replace function public.admin_list_platform_staff_directory()
returns table (
  user_id uuid,
  email text,
  display_name text,
  department text,
  departments text[],
  permissions text[],
  active boolean,
  invited_at timestamptz,
  last_sign_in_at timestamptz,
  professional_title text
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth
as $function$
begin
  if auth.uid() is null or not public.has_role(auth.uid(),'admin') then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return query
  select s.user_id, coalesce(u.email,'')::text,
    coalesce(nullif(btrim(p.full_name),''),nullif(btrim(u.raw_user_meta_data->>'full_name'),''),nullif(split_part(coalesce(u.email,''),'@',1),''),'Collaborateur ElooGo')::text,
    s.department, s.departments, s.permissions, s.active, s.invited_at, u.last_sign_in_at,
    coalesce(s.email_title,'')::text
  from public.platform_staff s
  join auth.users u on u.id=s.user_id
  left join public.profiles p on p.id=s.user_id
  order by s.active desc,s.created_at desc;
end;
$function$;
revoke all on function public.admin_list_platform_staff_directory() from public, anon;
grant execute on function public.admin_list_platform_staff_directory() to authenticated;

create or replace function public.admin_update_platform_staff_title(p_user uuid, p_title text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
declare v_title text := nullif(btrim(coalesce(p_title,'')),'');
begin
  if auth.uid() is null or not public.has_role(auth.uid(),'admin') then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_user is null or not exists(select 1 from public.platform_staff where user_id=p_user) then
    raise exception 'staff_not_found' using errcode='P0002';
  end if;
  if char_length(coalesce(v_title,'')) > 120 then
    raise exception 'title_too_long' using errcode='22023';
  end if;
  update public.platform_staff set email_title=v_title, updated_at=now() where user_id=p_user;
  perform public.platform_log('platform_staff.title_updated',jsonb_build_object('title_configured',v_title is not null));
  return true;
end;
$function$;
revoke all on function public.admin_update_platform_staff_title(uuid,text) from public, anon;
grant execute on function public.admin_update_platform_staff_title(uuid,text) to authenticated;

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
  if auth.uid() is null or not (
    public.has_role(auth.uid(),'admin'::public.app_role)
    or (
      exists (select 1 from public.user_roles r where r.user_id=auth.uid() and r.role::text='support')
      and not exists (select 1 from public.user_roles a where a.user_id=auth.uid() and a.role::text='admin')
    )
  ) then
    raise exception 'forbidden' using errcode='42501';
  end if;

  return query
  select u.id,
    coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'),''),nullif(btrim(u.raw_user_meta_data->>'name'),''),nullif(split_part(coalesce(u.email,''),'@',1),''),'Agent ElooGo')::text,
    coalesce(u.email,'')::text,
    coalesce(nullif(s.department,''),r.role::text)::text,
    coalesce(nullif(btrim(s.email_title),''),(select nullif(btrim(email_default_title),'') from public.platform_settings where id=1),'Équipe ElooGo')::text,
    coalesce(nullif(btrim(u.raw_user_meta_data->>'avatar_url'),''),nullif(btrim(u.raw_user_meta_data->>'picture'),''))::text
  from auth.users u
  join public.user_roles r on r.user_id=u.id
  left join public.platform_staff s on s.user_id=u.id and s.active=true
  where r.role::text in ('admin','support')
  order by case when s.department='product' then 0 when r.role::text='support' then 1 else 2 end,
    coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'),''),u.email,u.id::text);
end;
$function$;
revoke all on function public.list_platform_support_agents() from public, anon;
grant execute on function public.list_platform_support_agents() to authenticated;
comment on function public.list_platform_support_agents() is
  'Lists authorized ElooGo support agents and their configured professional titles, including technical/product specialists.';

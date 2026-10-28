-- Department-scoped ElooGo platform staff, managed only by Super Admin.
create table if not exists public.platform_staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  department text not null check (department in ('support','recruitment','finance','operations','product')),
  permissions text[] not null default '{}',
  active boolean not null default true,
  invited_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_staff_permissions_allowed check (
    permissions <@ array['support.manage','opportunities.manage','finance.view','operations.view','product.manage']::text[]
  )
);
alter table public.platform_staff enable row level security;
revoke all on table public.platform_staff from public, anon, authenticated;

create or replace function public.admin_list_platform_staff()
returns table (user_id uuid, email text, display_name text, department text, permissions text[], active boolean, invited_at timestamptz, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, auth
as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode='42501'; end if;
  return query select s.user_id, coalesce(u.email,'')::text,
    coalesce(nullif(btrim(p.full_name),''), nullif(btrim(u.raw_user_meta_data->>'full_name'),''), nullif(split_part(coalesce(u.email,''),'@',1),''), 'Collaborateur ElooGo')::text,
    s.department, s.permissions, s.active, s.invited_at, u.last_sign_in_at
  from public.platform_staff s join auth.users u on u.id=s.user_id left join public.profiles p on p.id=s.user_id
  order by s.active desc, s.created_at desc;
end; $$;
revoke all on function public.admin_list_platform_staff() from public, anon;
grant execute on function public.admin_list_platform_staff() to authenticated;

create or replace function public.admin_update_platform_staff(p_user uuid, p_department text, p_permissions text[], p_active boolean default true)
returns boolean language plpgsql security definer set search_path = pg_catalog, public, auth
as $$
declare v_permissions text[] := coalesce(p_permissions, '{}'::text[]);
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden' using errcode='42501'; end if;
  if p_user is null or not exists(select 1 from auth.users where id=p_user) then raise exception 'user_not_found' using errcode='P0002'; end if;
  if p_user=auth.uid() then raise exception 'cannot_change_own_staff_access' using errcode='22023'; end if;
  if p_department not in ('support','recruitment','finance','operations','product') then raise exception 'invalid_department' using errcode='22023'; end if;
  if not (v_permissions <@ array['support.manage','opportunities.manage','finance.view','operations.view','product.manage']::text[]) then raise exception 'invalid_staff_permission' using errcode='22023'; end if;
  insert into public.platform_staff(user_id,department,permissions,active,updated_at)
  values(p_user,p_department,v_permissions,coalesce(p_active,true),now())
  on conflict(user_id) do update set department=excluded.department,permissions=excluded.permissions,active=excluded.active,updated_at=now();
  if p_department='support' and coalesce(p_active,true) then
    insert into public.user_roles(user_id,role) values(p_user,'support') on conflict do nothing;
  else
    delete from public.user_roles where user_id=p_user and role::text='support';
  end if;
  perform public.platform_log('platform_staff.updated',jsonb_build_object('department',p_department,'active',coalesce(p_active,true),'permissions',v_permissions));
  return true;
end; $$;
revoke all on function public.admin_update_platform_staff(uuid,text,text[],boolean) from public, anon;
grant execute on function public.admin_update_platform_staff(uuid,text,text[],boolean) to authenticated;

create or replace function public.admin_remove_platform_staff(p_user uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(),'admin') then raise exception 'forbidden' using errcode='42501'; end if;
  if p_user is null or p_user=auth.uid() then raise exception 'cannot_remove_self' using errcode='22023'; end if;
  delete from public.platform_staff where user_id=p_user;
  delete from public.user_roles where user_id=p_user and role::text='support';
  perform public.platform_log('platform_staff.removed',jsonb_build_object('staff_removed',true));
  return found;
end; $$;
revoke all on function public.admin_remove_platform_staff(uuid) from public, anon;
grant execute on function public.admin_remove_platform_staff(uuid) to authenticated;

create or replace function public.claim_platform_staff_permission(p_permission text)
returns boolean language sql stable security definer set search_path = pg_catalog, public
as $$ select auth.uid() is not null and (public.has_role(auth.uid(),'admin') or exists(
  select 1 from public.platform_staff s where s.user_id=auth.uid() and s.active=true and p_permission=any(s.permissions)
)); $$;
revoke all on function public.claim_platform_staff_permission(text) from public, anon;
grant execute on function public.claim_platform_staff_permission(text) to authenticated;

create or replace function public.my_platform_staff_profile()
returns jsonb language sql stable security definer set search_path = pg_catalog, public
as $$ select jsonb_build_object('department',s.department,'permissions',s.permissions,'active',s.active)
from public.platform_staff s where s.user_id=auth.uid() and s.active=true; $$;
revoke all on function public.my_platform_staff_profile() from public, anon;
grant execute on function public.my_platform_staff_profile() to authenticated;

create or replace function public.list_platform_opportunities(p_kind text default null)
returns table (id uuid, kind text, name text, email text, phone text, organization text, role text, experience text, cv_url text, message text, status text, created_at timestamptz)
language plpgsql stable security definer set search_path = pg_catalog, public, auth, platform_private
as $function$
begin
  if auth.uid() is null or not (public.has_role(auth.uid(),'admin') or public.claim_platform_staff_permission('opportunities.manage')) then raise exception 'forbidden' using errcode='42501'; end if;
  return query select o.id,o.kind,o.name,o.email,o.phone,o.organization,o.role,o.experience,o.cv_url,o.message,o.status,o.created_at
  from platform_private.opportunities o where p_kind is null or o.kind=p_kind order by o.created_at desc limit 500;
end; $function$;
revoke all on function public.list_platform_opportunities(text) from public, anon;
grant execute on function public.list_platform_opportunities(text) to authenticated;

create or replace function public.set_platform_opportunity_status(p_id uuid, p_status text)
returns boolean language plpgsql security definer set search_path = pg_catalog, public, auth, platform_private
as $function$
begin
  if auth.uid() is null or not (public.has_role(auth.uid(),'admin') or public.claim_platform_staff_permission('opportunities.manage')) then raise exception 'forbidden' using errcode='42501'; end if;
  if p_status not in ('new','reviewing','shortlisted','contacted','accepted','declined','closed') then raise exception 'invalid_status' using errcode='22023'; end if;
  update platform_private.opportunities set status=p_status,updated_at=now() where id=p_id;
  return found;
end; $function$;
revoke all on function public.set_platform_opportunity_status(uuid,text) from public, anon;
grant execute on function public.set_platform_opportunity_status(uuid,text) to authenticated;

-- ElooGo public career and partnership pipeline.
-- Submissions are private; only platform administrators may read or update them.
create schema if not exists platform_private;
revoke all on schema platform_private from public, anon, authenticated;

create table if not exists platform_private.opportunities (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('career','partnership')),
  name text not null,
  email text not null,
  phone text,
  organization text,
  role text,
  experience text,
  cv_url text,
  message text not null,
  status text not null default 'new' check (status in ('new','reviewing','shortlisted','contacted','accepted','declined','closed')),
  submitted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists opportunities_kind_status_created_idx
  on platform_private.opportunities(kind, status, created_at desc);
create index if not exists opportunities_email_created_idx
  on platform_private.opportunities(lower(email), created_at desc);
alter table platform_private.opportunities enable row level security;
drop policy if exists opportunities_deny_client on platform_private.opportunities;
create policy opportunities_deny_client on platform_private.opportunities
  for all to anon, authenticated using (false) with check (false);
revoke all on platform_private.opportunities from public, anon, authenticated;

create or replace function public.submit_platform_opportunity(
  p_kind text,
  p_name text,
  p_email text,
  p_phone text default null,
  p_organization text default null,
  p_role text default null,
  p_experience text default null,
  p_cv_url text default null,
  p_message text default null,
  p_website text default null
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, auth, platform_private
as $function$
declare
  v_id uuid;
  v_email text := lower(btrim(coalesce(p_email,'')));
  v_name text := btrim(coalesce(p_name,''));
  v_message text := btrim(coalesce(p_message,''));
begin
  -- Honeypot: respond like a success without storing automated submissions.
  if nullif(btrim(coalesce(p_website,'')), '') is not null then
    return gen_random_uuid();
  end if;
  if p_kind not in ('career','partnership') then raise exception 'invalid_kind' using errcode='22023'; end if;
  if length(v_name) < 2 or length(v_name) > 120 then raise exception 'invalid_name' using errcode='22023'; end if;
  if v_email !~* '^[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}$' or length(v_email)>254 then raise exception 'invalid_email' using errcode='22023'; end if;
  if length(v_message) < 20 or length(v_message) > 6000 then raise exception 'invalid_message' using errcode='22023'; end if;
  if length(coalesce(p_phone,'')) > 60 or length(coalesce(p_organization,'')) > 180
     or length(coalesce(p_role,'')) > 180 or length(coalesce(p_experience,'')) > 300 then
    raise exception 'invalid_field_length' using errcode='22023';
  end if;
  if nullif(btrim(coalesce(p_cv_url,'')),'') is not null and
     (p_kind <> 'career' or p_cv_url !~* '^https://[^[:space:]]+$' or length(p_cv_url)>1200) then
    raise exception 'invalid_cv_url' using errcode='22023';
  end if;
  if (select count(*) from platform_private.opportunities
      where lower(email)=v_email and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'rate_limited' using errcode='P0001';
  end if;

  insert into platform_private.opportunities(kind,name,email,phone,organization,role,experience,cv_url,message,submitted_by)
  values (
    p_kind, v_name, v_email, nullif(btrim(coalesce(p_phone,'')),''),
    nullif(btrim(coalesce(p_organization,'')),''),
    nullif(btrim(coalesce(p_role,'')),''),
    nullif(btrim(coalesce(p_experience,'')),''),
    nullif(btrim(coalesce(p_cv_url,'')),''),
    v_message, auth.uid()
  ) returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.submit_platform_opportunity(text,text,text,text,text,text,text,text,text,text) from public;
grant execute on function public.submit_platform_opportunity(text,text,text,text,text,text,text,text,text,text) to anon, authenticated;

create or replace function public.list_platform_opportunities(p_kind text default null)
returns table (
  id uuid, kind text, name text, email text, phone text, organization text,
  role text, experience text, cv_url text, message text, status text, created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, auth, platform_private
as $function$
begin
  if auth.uid() is null or not exists (
    select 1 from public.user_roles r where r.user_id=auth.uid() and r.role::text='admin'
  ) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return query
  select o.id,o.kind,o.name,o.email,o.phone,o.organization,o.role,o.experience,o.cv_url,o.message,o.status,o.created_at
  from platform_private.opportunities o
  where p_kind is null or o.kind=p_kind
  order by o.created_at desc
  limit 500;
end;
$function$;
revoke all on function public.list_platform_opportunities(text) from public, anon;
grant execute on function public.list_platform_opportunities(text) to authenticated;

create or replace function public.set_platform_opportunity_status(p_id uuid, p_status text)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, auth, platform_private
as $function$
begin
  if auth.uid() is null or not exists (
    select 1 from public.user_roles r where r.user_id=auth.uid() and r.role::text='admin'
  ) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_status not in ('new','reviewing','shortlisted','contacted','accepted','declined','closed') then
    raise exception 'invalid_status' using errcode='22023';
  end if;
  update platform_private.opportunities
    set status=p_status, updated_at=now()
    where id=p_id;
  return found;
end;
$function$;
revoke all on function public.set_platform_opportunity_status(uuid,text) from public, anon;
grant execute on function public.set_platform_opportunity_status(uuid,text) to authenticated;

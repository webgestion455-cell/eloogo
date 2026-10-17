-- ElooGo account/workspace deletion requests with a recoverable 30-day grace period.
-- Final physical erasure is deliberately a separate, audited operation; this migration
-- immediately takes requested workspaces offline and preserves a cancellation path.

alter table public.tenants drop constraint if exists tenants_status_check;
alter table public.tenants add constraint tenants_status_check
  check (status = any (array['active'::text, 'suspended'::text, 'deletion_pending'::text]));

create table if not exists sentinel_private.tenant_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  requested_by uuid references auth.users(id) on delete set null,
  account_request_id uuid,
  previous_status text not null check (previous_status in ('active','suspended')),
  previous_suspended_reason text,
  status text not null default 'requested' check (status in ('requested','cancelled','completed')),
  requested_at timestamptz not null default now(),
  scheduled_for timestamptz not null default (now() + interval '30 days'),
  cancelled_at timestamptz,
  processed_at timestamptz,
  request_source text not null default 'workspace'
);
create unique index if not exists tenant_deletion_one_open_request
  on sentinel_private.tenant_deletion_requests(tenant_id) where status='requested';

create table if not exists sentinel_private.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  email_snapshot text,
  status text not null default 'requested' check (status in ('requested','cancelled','completed')),
  requested_at timestamptz not null default now(),
  scheduled_for timestamptz not null default (now() + interval '30 days'),
  cancelled_at timestamptz,
  processed_at timestamptz
);
create unique index if not exists account_deletion_one_open_request
  on sentinel_private.account_deletion_requests(user_id) where status='requested';

alter table sentinel_private.tenant_deletion_requests enable row level security;
alter table sentinel_private.account_deletion_requests enable row level security;
drop policy if exists tenant_deletion_deny_client on sentinel_private.tenant_deletion_requests;
create policy tenant_deletion_deny_client on sentinel_private.tenant_deletion_requests
  for all to anon, authenticated using (false) with check (false);
drop policy if exists account_deletion_deny_client on sentinel_private.account_deletion_requests;
create policy account_deletion_deny_client on sentinel_private.account_deletion_requests
  for all to anon, authenticated using (false) with check (false);
revoke all on sentinel_private.tenant_deletion_requests from public, anon, authenticated;
revoke all on sentinel_private.account_deletion_requests from public, anon, authenticated;

create or replace function public.request_tenant_deletion(p_tenant uuid, p_confirmation text)
returns timestamptz
language plpgsql security definer
set search_path = pg_catalog, public, auth, sentinel_private
as $$
declare
  v_user uuid := auth.uid();
  v_tenant public.tenants%rowtype;
  v_due timestamptz;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode='42501'; end if;
  select * into v_tenant from public.tenants where id=p_tenant for update;
  if not found then raise exception 'tenant_not_found' using errcode='P0002'; end if;
  if p_confirmation is distinct from v_tenant.slug then raise exception 'confirmation_mismatch' using errcode='22023'; end if;
  if not exists (select 1 from public.tenant_members tm where tm.tenant_id=p_tenant and tm.user_id=v_user and tm.role='owner') then
    raise exception 'tenant_owner_required' using errcode='42501';
  end if;
  if exists (
    select 1 from public.tenant_members other
    where other.tenant_id=p_tenant and other.role='owner' and other.user_id<>v_user
  ) then
    raise exception 'transfer_shared_workspace_ownership_first' using errcode='22023';
  end if;
  if v_tenant.status='deletion_pending' then raise exception 'deletion_already_pending' using errcode='22023'; end if;

  insert into sentinel_private.tenant_deletion_requests
    (tenant_id, requested_by, previous_status, previous_suspended_reason, request_source)
  values (p_tenant, v_user, v_tenant.status, v_tenant.suspended_reason, 'workspace')
  returning scheduled_for into v_due;

  update public.tenants
     set status='deletion_pending',
         suspended_reason='Suppression demandée par le propriétaire. Période de récupération de 30 jours.'
   where id=p_tenant;
  return v_due;
end;
$$;

create or replace function public.cancel_tenant_deletion(p_tenant uuid)
returns boolean
language plpgsql security definer
set search_path = pg_catalog, public, auth, sentinel_private
as $$
declare v_user uuid := auth.uid(); v_req sentinel_private.tenant_deletion_requests%rowtype;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode='42501'; end if;
  select * into v_req from sentinel_private.tenant_deletion_requests
   where tenant_id=p_tenant and status='requested' and account_request_id is null
   for update;
  if not found or v_req.requested_by is distinct from v_user then
    raise exception 'deletion_request_not_found' using errcode='42501';
  end if;
  if not exists (select 1 from public.tenant_members tm where tm.tenant_id=p_tenant and tm.user_id=v_user and tm.role='owner') then
    raise exception 'tenant_owner_required' using errcode='42501';
  end if;
  update public.tenants set status=v_req.previous_status, suspended_reason=v_req.previous_suspended_reason
   where id=p_tenant and status='deletion_pending';
  update sentinel_private.tenant_deletion_requests set status='cancelled', cancelled_at=now() where id=v_req.id;
  return true;
end;
$$;

create or replace function public.request_account_deletion(p_confirmation text)
returns timestamptz
language plpgsql security definer
set search_path = pg_catalog, public, auth, sentinel_private
as $$
declare
  v_user uuid := auth.uid();
  v_email text := auth.jwt()->>'email';
  v_due timestamptz;
  v_t public.tenants%rowtype;
  v_account_id uuid;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode='42501'; end if;
  if coalesce(v_email,'')='' or lower(trim(p_confirmation)) <> lower(v_email) then
    raise exception 'confirmation_mismatch' using errcode='22023';
  end if;
  if coalesce(public.has_role(v_user, 'admin'::public.app_role), false) then
    raise exception 'platform_admin_account_requires_manual_review' using errcode='42501';
  end if;

  if exists (
    select 1 from public.tenant_members tm
    where tm.user_id=v_user and tm.role='owner'
      and exists (select 1 from public.tenant_members other
                  where other.tenant_id=tm.tenant_id and other.role='owner' and other.user_id<>v_user)
  ) then
    raise exception 'transfer_shared_workspace_ownership_first' using errcode='22023';
  end if;

  insert into sentinel_private.account_deletion_requests(user_id,email_snapshot)
  values (v_user, v_email) returning id, scheduled_for into v_account_id, v_due;

  for v_t in
    select t.* from public.tenants t
    join public.tenant_members tm on tm.tenant_id=t.id
    where tm.user_id=v_user and tm.role='owner'
      and t.status in ('active','suspended')
    for update of t
  loop
    insert into sentinel_private.tenant_deletion_requests
      (tenant_id, requested_by, account_request_id, previous_status, previous_suspended_reason, request_source)
    values (v_t.id, v_user, v_account_id, v_t.status, v_t.suspended_reason, 'account');
    update public.tenants
       set status='deletion_pending',
           suspended_reason='Fermeture du compte propriétaire demandée. Période de récupération de 30 jours.'
     where id=v_t.id;
  end loop;

  return v_due;
end;
$$;

create or replace function public.cancel_account_deletion()
returns boolean
language plpgsql security definer
set search_path = pg_catalog, public, auth, sentinel_private
as $$
declare v_user uuid := auth.uid(); v_req sentinel_private.account_deletion_requests%rowtype;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode='42501'; end if;
  select * into v_req from sentinel_private.account_deletion_requests
   where user_id=v_user and status='requested' for update;
  if not found then return false; end if;

  update public.tenants t
     set status=td.previous_status, suspended_reason=td.previous_suspended_reason
    from sentinel_private.tenant_deletion_requests td
   where td.account_request_id=v_req.id and td.status='requested'
     and t.id=td.tenant_id and t.status='deletion_pending';
  update sentinel_private.tenant_deletion_requests
     set status='cancelled', cancelled_at=now()
   where account_request_id=v_req.id and status='requested';
  update sentinel_private.account_deletion_requests
     set status='cancelled', cancelled_at=now() where id=v_req.id;
  return true;
end;
$$;

create or replace function public.my_account_deletion_status()
returns table(requested boolean, scheduled_for timestamptz)
language sql stable security definer
set search_path = pg_catalog, auth, sentinel_private
as $$
  select true, r.scheduled_for
  from sentinel_private.account_deletion_requests r
  where r.user_id=auth.uid() and r.status='requested'
  limit 1
$$;

revoke all on function public.request_tenant_deletion(uuid,text) from public, anon;
revoke all on function public.cancel_tenant_deletion(uuid) from public, anon;
revoke all on function public.request_account_deletion(text) from public, anon;
revoke all on function public.cancel_account_deletion() from public, anon;
revoke all on function public.my_account_deletion_status() from public, anon;
grant execute on function public.request_tenant_deletion(uuid,text) to authenticated;
grant execute on function public.cancel_tenant_deletion(uuid) to authenticated;
grant execute on function public.request_account_deletion(text) to authenticated;
grant execute on function public.cancel_account_deletion() to authenticated;
grant execute on function public.my_account_deletion_status() to authenticated;

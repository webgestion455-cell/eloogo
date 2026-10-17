\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid
language sql stable
as $uid$ select nullif(current_setting('test.user_id', true), '')::uuid $uid$;
create function auth.jwt() returns jsonb
language sql stable
as $jwt$ select jsonb_build_object('email', current_setting('test.email', true)) $jwt$;
create type public.app_role as enum ('admin');
create function public.has_role(_user_id uuid, _role public.app_role) returns boolean
language sql stable
as $role$ select auth.uid() is not null and _user_id=auth.uid() and coalesce(current_setting('test.is_admin', true), 'false')='true' $role$;
create table public.tenants (
  id uuid primary key,
  slug text not null,
  status text not null default 'active' constraint tenants_status_check check (status in ('active','suspended')),
  suspended_reason text
);

create table public.tenant_members (
  tenant_id uuid not null,
  user_id uuid not null,
  role text not null,
  primary key (tenant_id, user_id)
);
create function public.claim_platform_admin() returns boolean
language sql stable
as $$ select coalesce(current_setting('test.is_admin', true), 'false') = 'true' $$;

\i supabase/migrations/20261016222902_security_sentinel_tenant_member_identity_guard.sql
\i supabase/migrations/20261016225153_security_sentinel_private_center.sql
\i supabase/migrations/20261016225254_security_sentinel_explicit_deny_policies.sql
\i supabase/migrations/20261017120000_workspace_account_deletion_requests.sql

insert into public.tenant_members (tenant_id, user_id, role)
values ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'member');

do $test$
begin
  begin
    update public.tenant_members
      set tenant_id = '22222222-2222-4222-8222-222222222222'
      where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    raise exception 'SECURITY TEST FAILED: tenant_id reassignment unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;

  begin
    update public.tenant_members
      set user_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
      where tenant_id = '11111111-1111-4111-8111-111111111111';
    raise exception 'SECURITY TEST FAILED: user_id reassignment unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;

  if not exists (
    select 1 from public.tenant_members
    where tenant_id = '11111111-1111-4111-8111-111111111111'
      and user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  ) then
    raise exception 'SECURITY TEST FAILED: original membership changed';
  end if;
end
$test$;

set test.is_admin = 'false';
do $test$
begin
  begin
    perform public.sentinel_admin_overview();
    raise exception 'SECURITY TEST FAILED: non-admin accessed Sentinel';
  exception when insufficient_privilege then
    null;
  end;
end
$test$;

set test.is_admin = 'true';
set test.user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select public.sentinel_admin_overview();

do $test$
begin
  if (select count(*) from sentinel_private.audit_events where event_type = 'sentinel.dashboard.viewed') <> 1 then
    raise exception 'SECURITY TEST FAILED: admin access was not audited';
  end if;
  if has_schema_privilege('authenticated', 'sentinel_private', 'USAGE') then
    raise exception 'SECURITY TEST FAILED: authenticated has direct schema access';
  end if;
  if has_table_privilege('authenticated', 'sentinel_private.findings', 'SELECT') then
    raise exception 'SECURITY TEST FAILED: authenticated has direct findings access';
  end if;
  if has_function_privilege('anon', 'public.sentinel_admin_overview()', 'EXECUTE') then
    raise exception 'SECURITY TEST FAILED: anon can execute Sentinel RPC';
  end if;
  if not has_function_privilege('authenticated', 'public.sentinel_admin_overview()', 'EXECUTE') then
    raise exception 'SECURITY TEST FAILED: authenticated cannot reach guarded RPC';
  end if;
end
$test$;

-- Exercise deletion requests only against synthetic isolated rows.
insert into auth.users(id,email) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','owner@example.test');
insert into public.tenants(id,slug,status) values ('33333333-3333-4333-8333-333333333333','owner-space','active');
insert into public.tenant_members(tenant_id,user_id,role)
values ('33333333-3333-4333-8333-333333333333','cccccccc-cccc-4ccc-8ccc-cccccccccccc','owner');
set test.user_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
set test.email = 'owner@example.test';
set test.is_admin = 'false';

do $test$
declare v_due timestamptz;
begin
  v_due := public.request_tenant_deletion('33333333-3333-4333-8333-333333333333','owner-space');
  if v_due < now() + interval '29 days' then raise exception 'SECURITY TEST FAILED: workspace deletion grace period too short'; end if;
  if (select status from public.tenants where id='33333333-3333-4333-8333-333333333333') <> 'deletion_pending' then
    raise exception 'SECURITY TEST FAILED: workspace was not taken offline';
  end if;
  perform public.cancel_tenant_deletion('33333333-3333-4333-8333-333333333333');
  if (select status from public.tenants where id='33333333-3333-4333-8333-333333333333') <> 'active' then
    raise exception 'SECURITY TEST FAILED: workspace recovery did not restore status';
  end if;
  v_due := public.request_account_deletion('owner@example.test');
  if v_due < now() + interval '29 days' then raise exception 'SECURITY TEST FAILED: account deletion grace period too short'; end if;
  if (select status from public.tenants where id='33333333-3333-4333-8333-333333333333') <> 'deletion_pending' then
    raise exception 'SECURITY TEST FAILED: account closure did not take owned workspace offline';
  end if;
  if not exists (select 1 from public.my_account_deletion_status() where requested=true) then
    raise exception 'SECURITY TEST FAILED: account closure status missing';
  end if;
  perform public.cancel_account_deletion();
  if (select status from public.tenants where id='33333333-3333-4333-8333-333333333333') <> 'active' then
    raise exception 'SECURITY TEST FAILED: account recovery did not restore owned workspace';
  end if;
end
$test$;

select 'PASS: tenant/user reassignment blocked; Sentinel access guarded; deletion requests owner-scoped, reversible and isolated' as result;

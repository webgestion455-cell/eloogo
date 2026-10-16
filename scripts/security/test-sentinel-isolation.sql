\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid
language sql stable
as $$ select nullif(current_setting('test.user_id', true), '')::uuid $$;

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

select 'PASS: tenant/user reassignment blocked; non-admin Sentinel access denied; admin read audited; private tables not directly accessible' as result;

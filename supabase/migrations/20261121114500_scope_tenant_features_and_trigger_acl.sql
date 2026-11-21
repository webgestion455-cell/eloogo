-- Do not expose a tenant's plan entitlements to arbitrary signed-in users.
-- Tenant dashboard callers must be active members and satisfy the same MFA rule
-- as the rest of the tenant data plane.
create or replace function public.tenant_features(_tenant uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.is_tenant_member(_tenant) then
      coalesce(
        (select p.features
           from public.plans p
          where p.code = public.effective_plan(_tenant)),
        '{}'::jsonb
      ) || jsonb_build_object('plan', public.effective_plan(_tenant))
    else '{}'::jsonb
  end;
$$;

-- Trigger functions are invoked by PostgreSQL's trigger manager, not through
-- PostgREST RPC. Remove default PUBLIC/anon/authenticated EXECUTE grants so
-- they cannot be called as standalone RPC endpoints.
do $$
declare
  f record;
begin
  for f in
    select distinct
           n.nspname as schema_name,
           p.proname as function_name,
           pg_get_function_identity_arguments(p.oid) as identity_args
      from pg_trigger t
      join pg_proc p on p.oid = t.tgfoid
      join pg_namespace n on n.oid = p.pronamespace
     where not t.tgisinternal
       and n.nspname = 'public'
       and (
         has_function_privilege('anon', p.oid, 'EXECUTE')
         or has_function_privilege('authenticated', p.oid, 'EXECUTE')
       )
  loop
    execute format(
      'revoke execute on function %I.%I(%s) from public, anon, authenticated',
      f.schema_name,
      f.function_name,
      f.identity_args
    );
  end loop;
end;
$$;

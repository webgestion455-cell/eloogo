-- InvesTrade: allow trusted ElooGo platform administrators into the
-- InvesTrade administration workspace, even after the first InvesTrade admin
-- has already been claimed.
create or replace function private.investrade_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    exists (
      select 1
      from public.investrade_admins a
      where a.user_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.user_roles r
      where r.user_id = (select auth.uid())
        and r.role = 'admin'
    );
$function$;

create or replace function public.investrade_claim_initial_admin()
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  current_user_id uuid := (select auth.uid());
  is_platform_admin boolean := false;
begin
  if current_user_id is null then
    return false;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('investrade_initial_admin_bootstrap')
  );

  select exists (
    select 1
    from public.user_roles r
    where r.user_id = current_user_id
      and r.role = 'admin'
  ) into is_platform_admin;

  -- A trusted ElooGo platform administrator must not be blocked by the
  -- one-time initial-admin bootstrap having already been claimed.
  if is_platform_admin then
    insert into public.investrade_admins(user_id, created_by)
    values (current_user_id, current_user_id)
    on conflict (user_id) do nothing;
    return true;
  end if;

  if exists (select 1 from public.investrade_admins) then
    return exists (
      select 1
      from public.investrade_admins a
      where a.user_id = current_user_id
    );
  end if;

  return false;
end;
$function$;

-- Order requests may be submitted before identity verification. KYC review
-- and withdrawal controls remain separate; this policy does not permit a
-- client to approve or execute broker orders.
drop policy if exists "investrade orders owner insert" on public.investrade_orders;
create policy "investrade orders owner insert"
on public.investrade_orders
for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and status = 'submitted'
  and disclaimer_accepted = true
  and reviewed_by is null
  and reviewed_at is null
  and exists (
    select 1
    from public.investrade_profiles p
    where p.user_id = (select auth.uid())
  )
);

comment on policy "investrade orders owner insert" on public.investrade_orders is
  'Allows authenticated investors with a profile to submit an order request before KYC approval; withdrawal restrictions and server-side admin review remain in force.';

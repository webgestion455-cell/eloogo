create table if not exists public.investrade_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);

alter table public.investrade_admins enable row level security;
revoke all on table public.investrade_admins from anon, authenticated;
grant select on table public.investrade_admins to authenticated;
drop policy if exists "investrade admins can read own membership" on public.investrade_admins;
create policy "investrade admins can read own membership"
  on public.investrade_admins for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function private.investrade_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.investrade_admins a
    where a.user_id = (select auth.uid())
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
begin
  if current_user_id is null then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('investrade_initial_admin_bootstrap'));
  if exists (select 1 from public.investrade_admins) then
    return exists (select 1 from public.investrade_admins a where a.user_id = current_user_id);
  end if;
  if not exists (
    select 1 from public.user_roles r
    where r.user_id = current_user_id and r.role = 'admin'
  ) then return false; end if;
  insert into public.investrade_admins(user_id, created_by)
  values (current_user_id, current_user_id)
  on conflict (user_id) do nothing;
  return exists (select 1 from public.investrade_admins a where a.user_id = current_user_id);
end;
$function$;

revoke all on function public.investrade_claim_initial_admin() from public, anon;
grant execute on function public.investrade_claim_initial_admin() to authenticated;

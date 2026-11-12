create table if not exists public.tenant_admin_mfa_sessions (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  verified_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (tenant_id, user_id, session_id)
);
create index if not exists tenant_admin_mfa_sessions_expiry_idx
  on public.tenant_admin_mfa_sessions (expires_at);
alter table public.tenant_admin_mfa_sessions enable row level security;

create or replace function public.my_tenants_for_selection()
returns table (
  id uuid,
  slug text,
  name text,
  sector text,
  plan_code text,
  role text
)
language sql
stable
security definer
set search_path = public
as $$
  select t.id, t.slug, t.name, t.sector, t.plan_code, m.role
  from public.tenant_members m
  join public.tenants t on t.id = m.tenant_id
  where m.user_id = auth.uid()
    and auth.uid() is not null
    and t.status = 'active'
  order by t.name;
$$;
revoke all on function public.my_tenants_for_selection() from public, anon;
grant execute on function public.my_tenants_for_selection() to authenticated;

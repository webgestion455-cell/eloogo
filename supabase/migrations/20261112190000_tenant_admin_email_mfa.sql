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
  order by t.name;
$$;
revoke all on function public.my_tenants_for_selection() from public, anon;
grant execute on function public.my_tenants_for_selection() to authenticated;

create table if not exists public.school_parent_notification_log (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  student_id uuid not null references public.records(id) on delete cascade,
  attendance_date date not null,
  attendance_status text not null check (attendance_status in ('absent', 'retard')),
  recipient_email text not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, student_id, attendance_date, attendance_status)
);
alter table public.school_parent_notification_log enable row level security;

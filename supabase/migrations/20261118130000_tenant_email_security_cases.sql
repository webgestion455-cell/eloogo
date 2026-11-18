-- Tenant email abuse controls: preserve verified custom-domain sending while stopping impersonation.
create table if not exists public.tenant_email_security_controls (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  status text not null default 'active' check (status in ('active','restricted','suspended')),
  reason text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  review_due_at timestamptz
);

create table if not exists public.tenant_email_security_cases (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  owner_email text,
  severity text not null default 'high' check (severity in ('medium','high','critical')),
  status text not null default 'open' check (status in ('open','under_review','awaiting_information','reinstated','restricted','closed')),
  detection_rule text not null,
  reasons jsonb not null default '[]'::jsonb,
  sender_identity text,
  recipient text,
  subject text,
  body_excerpt text,
  evidence jsonb not null default '{}'::jsonb,
  decision text check (decision in ('reinstated','restricted','closed')),
  decision_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tenant_email_security_cases_open_idx
  on public.tenant_email_security_cases(status, created_at desc);
create index if not exists tenant_email_security_cases_tenant_idx
  on public.tenant_email_security_cases(tenant_id, created_at desc);
alter table public.tenant_email_security_controls enable row level security;
alter table public.tenant_email_security_cases enable row level security;
revoke all on public.tenant_email_security_controls from anon, authenticated;
revoke all on public.tenant_email_security_cases from anon, authenticated;

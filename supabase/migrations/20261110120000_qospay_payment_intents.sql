create table if not exists public.qospay_payment_intents (
  id uuid primary key default gen_random_uuid(),
  trans_ref text not null unique,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  purpose text not null check (purpose in ('subscription','domain','live_messages')),
  amount numeric(14,2) not null check (amount > 0),
  currency_code text not null,
  status text not null default 'PENDING' check (status in ('PENDING','SUCCESSFUL','FAILED','REVERSAL_REVIEW_REQUIRED')),
  provider_reference text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  confirmed_at timestamptz
);

create index if not exists qospay_payment_intents_tenant_created_idx
  on public.qospay_payment_intents (tenant_id, created_at desc);
create index if not exists qospay_payment_intents_pending_idx
  on public.qospay_payment_intents (status, created_at)
  where status = 'PENDING';

alter table public.qospay_payment_intents enable row level security;
revoke all on public.qospay_payment_intents from anon, authenticated;
grant all on public.qospay_payment_intents to service_role;

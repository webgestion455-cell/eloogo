-- ElooGo Partners: affiliate, referral and commercial partner foundation.
-- Client users cannot create or edit referral attribution, commissions, payouts, or program settings.
create table if not exists public.partner_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 2 and 160),
  contact_email text not null,
  partner_type text not null default 'affiliate' check (partner_type in ('affiliate','referrer','commercial')),
  code text not null unique check (code ~ '^[a-zA-Z0-9-]{6,80}$'),
  status text not null default 'pending' check (status in ('pending','approved','rejected','suspended')),
  commission_rate numeric(5,2) not null default 20 check (commission_rate >= 0 and commission_rate <= 30),
  commission_months integer not null default 12 check (commission_months between 0 and 60),
  minimum_payout numeric(12,2) not null default 50 check (minimum_payout >= 0),
  payout_currency text not null default 'XOF',
  payout_method text check (payout_method in ('bank_transfer','mobile_money','manual')),
  payout_details jsonb not null default '{}'::jsonb,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.partner_referrals (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partner_profiles(id) on delete cascade,
  referred_user_id uuid references auth.users(id) on delete set null,
  tenant_id uuid references public.tenants(id) on delete set null,
  referral_code text not null,
  status text not null default 'clicked' check (status in ('clicked','registered','converted','cancelled','fraud_review')),
  first_seen_at timestamptz not null default now(),
  registered_at timestamptz,
  converted_at timestamptz,
  attribution_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (referred_user_id)
);
create index if not exists partner_referrals_partner_created_idx on public.partner_referrals(partner_id, created_at desc);
create index if not exists partner_referrals_tenant_idx on public.partner_referrals(tenant_id);
create table if not exists public.partner_commissions (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partner_profiles(id) on delete restrict,
  referral_id uuid references public.partner_referrals(id) on delete set null,
  payment_provider text,
  payment_reference text,
  payment_event_key text unique,
  gross_amount numeric(14,2) not null check (gross_amount >= 0),
  commission_rate numeric(5,2) not null check (commission_rate between 0 and 30),
  amount numeric(14,2) not null check (amount >= 0),
  currency text not null default 'XOF',
  status text not null default 'pending' check (status in ('pending','approved','available','paid','reversed','rejected')),
  eligible_at timestamptz,
  paid_at timestamptz,
  payout_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists partner_commissions_partner_status_idx on public.partner_commissions(partner_id, status, created_at desc);
create table if not exists public.partner_payout_requests (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partner_profiles(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  currency text not null default 'XOF',
  method text not null check (method in ('bank_transfer','mobile_money','manual')),
  destination_snapshot jsonb not null default '{}'::jsonb,
  status text not null default 'requested' check (status in ('requested','under_review','approved','processing','paid','rejected','cancelled')),
  requested_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  paid_at timestamptz,
  payment_reference text,
  admin_note text,
  created_at timestamptz not null default now()
);
create index if not exists partner_payout_requests_partner_idx on public.partner_payout_requests(partner_id, created_at desc);
alter table public.partner_commissions add constraint partner_commissions_payout_fk foreign key (payout_id) references public.partner_payout_requests(id) on delete set null;
create table if not exists public.partner_program_settings (
  id boolean primary key default true check (id),
  program_enabled boolean not null default true,
  default_commission_rate numeric(5,2) not null default 20 check (default_commission_rate between 0 and 30),
  commercial_commission_rate numeric(5,2) not null default 30 check (commercial_commission_rate between 0 and 30),
  commission_months integer not null default 12 check (commission_months between 0 and 60),
  minimum_payout numeric(12,2) not null default 50 check (minimum_payout >= 0),
  referral_reward_type text not null default 'credit' check (referral_reward_type in ('credit','discount','none')),
  updated_at timestamptz not null default now()
);
insert into public.partner_program_settings (id) values (true) on conflict (id) do nothing;
alter table public.partner_profiles enable row level security;
alter table public.partner_referrals enable row level security;
alter table public.partner_commissions enable row level security;
alter table public.partner_payout_requests enable row level security;
alter table public.partner_program_settings enable row level security;
create policy "partners_read_own_profile" on public.partner_profiles for select to authenticated using (user_id = (select auth.uid()));
create policy "partners_apply_for_self" on public.partner_profiles for insert to authenticated with check (
  user_id = (select auth.uid()) and status = 'pending' and commission_rate = 20 and commission_months = 12
  and reviewed_by is null and reviewed_at is null
);
create policy "partners_read_own_referrals" on public.partner_referrals for select to authenticated
using (exists (select 1 from public.partner_profiles p where p.id = partner_id and p.user_id = (select auth.uid())));
create policy "partners_read_own_commissions" on public.partner_commissions for select to authenticated
using (exists (select 1 from public.partner_profiles p where p.id = partner_id and p.user_id = (select auth.uid())));
create policy "partners_read_own_payouts" on public.partner_payout_requests for select to authenticated
using (exists (select 1 from public.partner_profiles p where p.id = partner_id and p.user_id = (select auth.uid())));
revoke insert, update, delete on public.partner_referrals from anon, authenticated;
revoke insert, update, delete on public.partner_commissions from anon, authenticated;
revoke insert, update, delete on public.partner_payout_requests from anon, authenticated;
revoke insert, update, delete on public.partner_program_settings from anon, authenticated;
grant select on public.partner_profiles, public.partner_referrals, public.partner_commissions, public.partner_payout_requests to authenticated;
grant insert on public.partner_profiles to authenticated;
grant select on public.partner_program_settings to authenticated;

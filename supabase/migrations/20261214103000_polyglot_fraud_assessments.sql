create table if not exists public.fraud_assessments (
  id uuid primary key default gen_random_uuid(),
  assessment_key text not null unique
    check (assessment_key ~ '^[a-f0-9]{64}$'),
  request_digest text not null
    check (request_digest ~ '^[a-f0-9]{64}$'),
  buyer_user_id uuid references auth.users(id) on delete set null,
  guest_session_hash text
    check (guest_session_hash is null or guest_session_hash ~ '^[a-f0-9]{64}$'),
  order_id uuid references public.mp_orders(id) on delete set null,
  country_code text not null
    check (country_code ~ '^[A-Z]{2}$'),
  amount_minor bigint not null check (amount_minor >= 0),
  item_quantity integer not null check (item_quantity between 1 and 100000),
  seller_count integer not null check (seller_count between 1 and 10000),
  orders_24h integer not null check (orders_24h between 0 and 100000),
  risk_score smallint not null check (risk_score between 0 and 100),
  decision text not null
    check (decision in ('allow', 'review_required', 'approved', 'blocked')),
  reason_codes text[] not null default '{}',
  model_version text not null check (length(model_version) between 1 and 80),
  features jsonb not null default '{}'::jsonb
    check (jsonb_typeof(features) = 'object'),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  review_reason text check (review_reason is null or length(review_reason) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fraud_assessment_review_consistency check (
    (decision in ('approved', 'blocked') and reviewed_by is not null and reviewed_at is not null)
    or (decision in ('allow', 'review_required') and reviewed_by is null and reviewed_at is null)
  ),
  constraint fraud_assessment_actor_consistency check (
    (buyer_user_id is not null and guest_session_hash is null)
    or (buyer_user_id is null and guest_session_hash is not null)
  )
);

create index if not exists fraud_assessments_review_queue_idx
  on public.fraud_assessments (created_at desc)
  where decision = 'review_required';

create index if not exists fraud_assessments_buyer_velocity_idx
  on public.fraud_assessments (buyer_user_id, created_at desc)
  where buyer_user_id is not null;

alter table public.fraud_assessments enable row level security;
alter table public.fraud_assessments force row level security;

revoke all on table public.fraud_assessments from public, anon, authenticated;
grant select, insert, update on table public.fraud_assessments to service_role;

comment on table public.fraud_assessments is
  'Private, idempotent ElooGo fraud assessments. Client roles have no direct access; reviewed through authenticated platform-admin server routes.';

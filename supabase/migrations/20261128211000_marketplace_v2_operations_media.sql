-- Marketplace operations: seller payouts, buyer returns, moderation audit and private media bucket.
begin;

create table if not exists public.mp_seller_payouts (
 id uuid primary key default gen_random_uuid(),
 seller_account_id uuid not null references public.mp_seller_accounts(id) on delete restrict,
 currency char(3) not null,
 amount_minor bigint not null check(amount_minor>0),
 status text not null default 'requested' check(status in ('requested','approved','processing','paid','rejected','failed')),
 payout_method text not null,
 payout_reference text,
 idempotency_key text not null unique,
 requested_at timestamptz not null default now(),
 processed_at timestamptz,
 processed_by uuid references auth.users(id) on delete set null,
 failure_reason text,
 metadata jsonb not null default '{}'::jsonb check(jsonb_typeof(metadata)='object'),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint mp_seller_payouts_currency_upper check(currency=upper(currency))
);
create index if not exists mp_seller_payouts_seller_date_idx on public.mp_seller_payouts(seller_account_id,created_at desc);

create table if not exists public.mp_return_requests (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.mp_orders(id) on delete restrict,
 seller_order_id uuid not null references public.mp_seller_orders(id) on delete restrict,
 order_item_id uuid references public.mp_order_items(id) on delete restrict,
 buyer_user_id uuid references auth.users(id) on delete set null,
 reason_code text not null,
 buyer_message text not null default '',
 status text not null default 'requested' check(status in ('requested','approved','rejected','item_shipped','received','refund_pending','refunded','closed')),
 requested_quantity integer not null default 1 check(requested_quantity between 1 and 1000),
 resolution text check(resolution in ('refund','replacement','store_credit')),
 admin_notes text,
 reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists mp_return_requests_order_idx on public.mp_return_requests(order_id,created_at desc);
create index if not exists mp_return_requests_seller_idx on public.mp_return_requests(seller_order_id,status);

create table if not exists public.mp_admin_audit_logs (
 id uuid primary key default gen_random_uuid(),
 actor_user_id uuid references auth.users(id) on delete set null,
 action text not null,
 entity_type text not null,
 entity_id text not null,
 before_state jsonb,
 after_state jsonb,
 reason text,
 created_at timestamptz not null default now()
);
create index if not exists mp_admin_audit_logs_entity_idx on public.mp_admin_audit_logs(entity_type,entity_id,created_at desc);

alter table public.mp_seller_payouts enable row level security;
alter table public.mp_return_requests enable row level security;
alter table public.mp_admin_audit_logs enable row level security;
revoke all on public.mp_seller_payouts,public.mp_return_requests,public.mp_admin_audit_logs from anon,authenticated;
grant all on public.mp_seller_payouts,public.mp_return_requests,public.mp_admin_audit_logs to service_role;

-- Private bucket: upload and read operations are issued by authenticated server handlers only.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('marketplace-private','marketplace-private',false,10485760,array['image/jpeg','image/png','image/webp','image/avif','video/mp4','video/webm'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;

commit;

begin;
create table if not exists public.mp_order_receipts(
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null unique references public.mp_orders(id) on delete restrict,
 receipt_number text not null unique,
 amount_minor bigint not null check(amount_minor>=0),
 currency char(3) not null,
 issued_at timestamptz not null default now(),
 receipt_data jsonb not null check(jsonb_typeof(receipt_data)='object'),
 created_at timestamptz not null default now(),
 constraint mp_order_receipts_currency_upper check(currency=upper(currency))
);
alter table public.mp_order_receipts enable row level security;
revoke all on public.mp_order_receipts from anon,authenticated;
grant all on public.mp_order_receipts to service_role;
commit;
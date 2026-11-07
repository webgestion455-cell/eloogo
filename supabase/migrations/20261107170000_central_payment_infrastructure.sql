-- ElooGo centralized payment infrastructure. Additive only; existing financial data is preserved.
create table if not exists public.payment_providers (
 id text primary key check (id in ('fedapay','kkiapay','qospay')),
 enabled boolean not null default false,
 environment text not null default 'test' check (environment in ('test','live')),
 account_status text not null default 'not_configured' check (account_status in ('not_configured','pending_verification','active','suspended')),
 maintenance boolean not null default false,
 api_status text not null default 'not_checked' check (api_status in ('not_checked','connected','error','not_configured')),
 webhook_url text, last_checked_at timestamptz, last_error text, updated_at timestamptz not null default now()
);
insert into public.payment_providers(id) values ('fedapay'),('kkiapay'),('qospay') on conflict (id) do nothing;

create table if not exists public.payment_countries (
 id uuid primary key default gen_random_uuid(), provider_id text not null references public.payment_providers(id) on delete restrict,
 merchant_country char(2) not null, payer_country char(2) not null, settlement_country char(2), currency char(3) not null,
 coverage_status text not null default 'needs_confirmation' check (coverage_status in ('documented','merchant_confirmed','needs_confirmation','unsupported')),
 source_url text, checked_at timestamptz, enabled boolean not null default false,
 unique(provider_id,merchant_country,payer_country,currency)
);
create table if not exists public.payment_methods (
 id text primary key, label text not null, category text not null check (category in ('mobile_money','wallet','card')),
 brand text, enabled boolean not null default false
);
insert into public.payment_methods(id,label,category,brand) values
 ('mtn_momo','MTN Mobile Money','mobile_money','MTN'),('moov_money','Moov Money','mobile_money','Moov'),
 ('celtiis_cash','Celtiis Cash','mobile_money','Celtiis'),('orange_money','Orange Money','mobile_money','Orange'),
 ('wave','Wave','wallet','Wave'),('free_money','Free Money','wallet','Free'),
 ('tmoney','TMoney / Mixx by Yas','mobile_money','Yas'),('visa','Visa','card','Visa'),('mastercard','Mastercard','card','Mastercard')
on conflict(id) do nothing;

create table if not exists public.provider_payment_methods (
 id uuid primary key default gen_random_uuid(), provider_id text not null references public.payment_providers(id) on delete restrict,
 country_code char(2) not null, method_id text not null references public.payment_methods(id) on delete restrict,
 currency char(3) not null, coverage_status text not null default 'needs_confirmation' check (coverage_status in ('documented','merchant_confirmed','needs_confirmation','unsupported')),
 enabled boolean not null default false, source_url text, checked_at timestamptz,
 unique(provider_id,country_code,method_id,currency)
);
create table if not exists public.payment_routing_rules (
 id uuid primary key default gen_random_uuid(), merchant_country char(2) not null, payer_country char(2) not null,
 purpose text not null check (purpose in ('eloogo_subscription','eloogo_live_credits','eloogo_domain','merchant_order','public_site')),
 method_id text references public.payment_methods(id), currency char(3), provider_order text[] not null default '{}',
 enabled boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.merchant_payment_accounts (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 provider_id text not null references public.payment_providers(id) on delete restrict, external_account_ref text,
 account_status text not null default 'pending_verification', metadata jsonb not null default '{}',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(tenant_id,provider_id)
);
create table if not exists public.merchant_payment_settings (
 tenant_id uuid primary key references public.tenants(id) on delete cascade, enabled boolean not null default false,
 collection_mode text not null default 'direct' check (collection_mode in ('direct','platform_authorized')),
 settings jsonb not null default '{}', updated_at timestamptz not null default now()
);
create table if not exists public.merchant_sales_countries (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id) on delete cascade,
 country_code char(2) not null, enabled boolean not null default false, created_at timestamptz not null default now(), unique(tenant_id,country_code)
);
create table if not exists public.payment_transactions (
 id uuid primary key default gen_random_uuid(), owner_type text not null check (owner_type in ('eloogo','merchant')),
 tenant_id uuid references public.tenants(id) on delete restrict,
 purpose text not null check (purpose in ('eloogo_subscription','eloogo_live_credits','eloogo_domain','merchant_order','public_site')),
 provider_id text not null references public.payment_providers(id) on delete restrict, provider_reference text,
 idempotency_key text not null unique, payer_country char(2) not null, merchant_country char(2) not null, settlement_country char(2),
 method_id text references public.payment_methods(id), currency char(3) not null, amount numeric(18,4) not null check (amount>0),
 provider_fee numeric(18,4) not null default 0, platform_fee numeric(18,4) not null default 0,
 status text not null default 'created' check (status in ('created','pending','succeeded','failed','cancelled','refunded','review_required')),
 metadata jsonb not null default '{}', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists payment_transactions_tenant_created_idx on public.payment_transactions(tenant_id,created_at desc);
create index if not exists payment_transactions_provider_ref_idx on public.payment_transactions(provider_id,provider_reference);
create index if not exists payment_transactions_status_created_idx on public.payment_transactions(status,created_at desc);
create table if not exists public.payment_attempts (
 id uuid primary key default gen_random_uuid(), transaction_id uuid not null references public.payment_transactions(id) on delete restrict,
 provider_id text not null references public.payment_providers(id) on delete restrict, provider_reference text, status text not null default 'created',
 request_metadata jsonb not null default '{}', response_metadata jsonb not null default '{}', started_at timestamptz not null default now(), finished_at timestamptz
);
create table if not exists public.payment_webhook_events (
 id uuid primary key default gen_random_uuid(), provider_id text not null references public.payment_providers(id) on delete restrict,
 event_reference text not null, event_type text not null, signature_valid boolean not null default false,
 payload jsonb not null default '{}', processed_at timestamptz, processing_status text not null default 'received',
 received_at timestamptz not null default now(), unique(provider_id,event_reference)
);
create table if not exists public.payment_refunds (
 id uuid primary key default gen_random_uuid(), transaction_id uuid not null references public.payment_transactions(id) on delete restrict,
 provider_id text not null references public.payment_providers(id) on delete restrict, provider_reference text,
 amount numeric(18,4) not null check (amount>0), currency char(3) not null, status text not null default 'requested',
 reason text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.payment_fees (
 id uuid primary key default gen_random_uuid(), provider_id text references public.payment_providers(id) on delete restrict,
 country_code char(2), method_id text references public.payment_methods(id), currency char(3) not null,
 provider_fee_fixed numeric(18,4) not null default 0, provider_fee_rate numeric(9,6) not null default 0,
 platform_fee_fixed numeric(18,4) not null default 0, platform_fee_rate numeric(9,6) not null default 0,
 fee_payer text not null default 'merchant' check (fee_payer in ('merchant','customer','platform')),
 effective_from timestamptz not null default now(), effective_to timestamptz
);
create table if not exists public.payment_audit_logs (
 id uuid primary key default gen_random_uuid(), actor_id uuid references auth.users(id) on delete set null,
 action text not null, entity_type text not null, entity_id text, old_value jsonb, new_value jsonb,
 ip_address inet, created_at timestamptz not null default now()
);
insert into public.payment_routing_rules(merchant_country,payer_country,purpose,provider_order,enabled)
select 'BJ','BJ',p.purpose,array['qospay','kkiapay']::text[],true
from unnest(array['eloogo_subscription','eloogo_live_credits','eloogo_domain','merchant_order','public_site']) as p(purpose)
where not exists (
 select 1 from public.payment_routing_rules r
 where r.merchant_country='BJ' and r.payer_country='BJ' and r.purpose=p.purpose and r.method_id is null and r.currency is null
);

do $payment_rls$
declare t text;
begin
 foreach t in array array['payment_providers','payment_countries','payment_methods','provider_payment_methods','payment_routing_rules','merchant_payment_accounts','merchant_payment_settings','merchant_sales_countries','payment_transactions','payment_attempts','payment_webhook_events','payment_refunds','payment_fees','payment_audit_logs']
 loop
  execute format('alter table public.%I enable row level security',t);
  execute format('drop policy if exists payment_admin_all on public.%I',t);
  execute format('create policy payment_admin_all on public.%I for all to authenticated using (public.has_role(auth.uid(), ''admin'')) with check (public.has_role(auth.uid(), ''admin''))',t);
 end loop;
end $payment_rls$;
grant select,insert,update,delete on public.payment_providers,public.payment_countries,public.payment_methods,public.provider_payment_methods,
 public.payment_routing_rules,public.merchant_payment_accounts,public.merchant_payment_settings,public.merchant_sales_countries,
 public.payment_transactions,public.payment_attempts,public.payment_webhook_events,public.payment_refunds,public.payment_fees,public.payment_audit_logs to authenticated;

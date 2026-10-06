create table public.plan_prices (
  plan_code text not null references public.plans(code) on delete cascade,
  region text not null check (region in ('africa','europe','north_america','world')),
  currency text not null,
  monthly numeric not null default 0,
  yearly numeric not null default 0,
  primary key (plan_code, region)
);
grant select on public.plan_prices to anon, authenticated;
grant insert, update, delete on public.plan_prices to authenticated;
grant all on public.plan_prices to service_role;
alter table public.plan_prices enable row level security;
create policy "prices public read" on public.plan_prices for select using (true);
create policy "prices admin write" on public.plan_prices for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
insert into public.plan_prices values
 ('essentiel','africa','XOF',0,0),('essentiel','europe','EUR',0,0),('essentiel','north_america','USD',0,0),('essentiel','world','USD',0,0),
 ('pro','africa','XOF',4900,49000),('pro','europe','EUR',12,120),('pro','north_america','USD',14,140),('pro','world','USD',9,90),
 ('business','africa','XOF',14900,149000),('business','europe','EUR',39,390),('business','north_america','USD',45,450),('business','world','USD',29,290)
on conflict do nothing;
update public.plans set price_monthly = 12, price_yearly = 120 where code = 'pro';
update public.plans set price_monthly = 39, price_yearly = 390 where code = 'business';

create table public.user_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  session_id text,
  label text not null,
  user_agent text,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, session_id)
);
grant select, insert, update, delete on public.user_devices to authenticated;
grant all on public.user_devices to service_role;
alter table public.user_devices enable row level security;
create policy "own devices" on public.user_devices for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.domains (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  hostname text not null unique,
  source text not null default 'connected' check (source in ('connected','purchased')),
  status text not null default 'pending_dns',
  verify_token text not null default encode(gen_random_bytes(12),'hex'),
  price numeric, currency text,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.domains to authenticated;
grant all on public.domains to service_role;
alter table public.domains enable row level security;
create policy "domains read" on public.domains for select to authenticated using (public.is_tenant_member(tenant_id));
create policy "domains write" on public.domains for insert to authenticated with check (public.has_tenant_permission(tenant_id,'settings.manage'));
create policy "domains delete" on public.domains for delete to authenticated using (public.has_tenant_permission(tenant_id,'settings.manage'));

create table public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  kind text not null check (kind in ('income','expense','refund','payout','fee')),
  amount numeric not null,
  currency text not null,
  method text,
  reference text,
  label text not null,
  reconciled boolean not null default false,
  occurred_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.ledger_entries to authenticated;
grant all on public.ledger_entries to service_role;
alter table public.ledger_entries enable row level security;
create policy "ledger read" on public.ledger_entries for select to authenticated using (public.has_tenant_permission(tenant_id,'billing.manage'));
create policy "ledger insert" on public.ledger_entries for insert to authenticated with check (public.has_tenant_permission(tenant_id,'billing.manage'));
create policy "ledger update" on public.ledger_entries for update to authenticated using (public.has_tenant_permission(tenant_id,'billing.manage'));
create policy "ledger delete" on public.ledger_entries for delete to authenticated using (public.has_tenant_permission(tenant_id,'billing.manage'));

create table public.site_templates (
  key text primary key,
  name text not null,
  theme jsonb not null default '{}'::jsonb,
  sections jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
grant select on public.site_templates to anon, authenticated;
grant insert, update, delete on public.site_templates to authenticated;
grant all on public.site_templates to service_role;
alter table public.site_templates enable row level security;
create policy "templates read" on public.site_templates for select using (true);
create policy "templates admin" on public.site_templates for all to authenticated using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
insert into public.site_templates (key,name,theme) values
 ('classique','Classique','{"primary":"#111111","accent":"#ec4899","font":"sans"}'),
 ('azur','Azur','{"primary":"#1d4ed8","accent":"#f59e0b","font":"sans"}'),
 ('emeraude','Émeraude','{"primary":"#047857","accent":"#ec4899","font":"sans"}') on conflict do nothing;
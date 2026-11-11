-- ElooGo Social Commerce: tenant-isolated social accounts and publication history.
-- OAuth credentials are encrypted by the application before they are stored here.
create table if not exists public.tenant_social_accounts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  provider text not null check (provider in ('facebook', 'instagram', 'tiktok')),
  account_type text not null check (account_type in ('facebook_page', 'instagram_business', 'tiktok_profile')),
  external_account_id text not null,
  account_name text not null,
  username text,
  access_token_ciphertext text not null,
  refresh_token_ciphertext text,
  token_expires_at timestamptz,
  scopes text[] not null default '{}',
  status text not null default 'active' check (status in ('active', 'expired', 'revoked', 'error')),
  metadata jsonb not null default '{}'::jsonb,
  connected_by uuid references auth.users(id) on delete set null,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  disconnected_at timestamptz,
  unique (tenant_id, provider, external_account_id)
);

create index if not exists tenant_social_accounts_tenant_provider_idx
  on public.tenant_social_accounts (tenant_id, provider, status);

alter table public.tenant_social_accounts enable row level security;
drop policy if exists "tenant social accounts read" on public.tenant_social_accounts;
create policy "tenant social accounts read" on public.tenant_social_accounts
  for select to authenticated using (public.has_tenant_permission(tenant_id, 'settings.manage'));
drop policy if exists "tenant social accounts insert" on public.tenant_social_accounts;
create policy "tenant social accounts insert" on public.tenant_social_accounts
  for insert to authenticated with check (public.has_tenant_permission(tenant_id, 'settings.manage'));
drop policy if exists "tenant social accounts update" on public.tenant_social_accounts;
create policy "tenant social accounts update" on public.tenant_social_accounts
  for update to authenticated using (public.has_tenant_permission(tenant_id, 'settings.manage'))
  with check (public.has_tenant_permission(tenant_id, 'settings.manage'));
drop policy if exists "tenant social accounts delete" on public.tenant_social_accounts;
create policy "tenant social accounts delete" on public.tenant_social_accounts
  for delete to authenticated using (public.has_tenant_permission(tenant_id, 'settings.manage'));
grant select, insert, update, delete on public.tenant_social_accounts to authenticated;
revoke all on public.tenant_social_accounts from anon;

create table if not exists public.tenant_social_oauth_states (
  state_hash text primary key,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('facebook', 'tiktok')),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tenant_social_oauth_states_expiry_idx
  on public.tenant_social_oauth_states (expires_at);
alter table public.tenant_social_oauth_states enable row level security;
revoke all on public.tenant_social_oauth_states from anon, authenticated;
grant all on public.tenant_social_oauth_states to service_role;

create table if not exists public.tenant_social_publications (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  social_account_id uuid references public.tenant_social_accounts(id) on delete set null,
  provider text not null check (provider in ('facebook', 'instagram', 'tiktok')),
  source_type text not null default 'product' check (source_type in ('product', 'menu_item', 'site')),
  source_id uuid,
  caption text not null,
  destination_url text not null,
  external_post_id text,
  external_post_url text,
  status text not null default 'draft' check (status in ('draft', 'publishing', 'published', 'failed', 'cancelled')),
  error_code text,
  scheduled_at timestamptz,
  published_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  idempotency_key text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, provider, idempotency_key)
);
create index if not exists tenant_social_publications_tenant_created_idx
  on public.tenant_social_publications (tenant_id, created_at desc);
create index if not exists tenant_social_publications_due_idx
  on public.tenant_social_publications (status, scheduled_at)
  where status in ('draft', 'publishing');

alter table public.tenant_social_publications enable row level security;
drop policy if exists "tenant social publications read" on public.tenant_social_publications;
create policy "tenant social publications read" on public.tenant_social_publications
  for select to authenticated using (public.has_tenant_permission(tenant_id, 'settings.manage'));
drop policy if exists "tenant social publications insert" on public.tenant_social_publications;
create policy "tenant social publications insert" on public.tenant_social_publications
  for insert to authenticated with check (public.has_tenant_permission(tenant_id, 'settings.manage'));
drop policy if exists "tenant social publications update" on public.tenant_social_publications;
create policy "tenant social publications update" on public.tenant_social_publications
  for update to authenticated using (public.has_tenant_permission(tenant_id, 'settings.manage'))
  with check (public.has_tenant_permission(tenant_id, 'settings.manage'));
grant select, insert, update on public.tenant_social_publications to authenticated;
revoke all on public.tenant_social_publications from anon;

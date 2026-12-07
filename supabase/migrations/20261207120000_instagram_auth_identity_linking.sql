-- Instagram professional OAuth identity mapping for ElooGo sign-in.
create table if not exists public.instagram_auth_identities (
  instagram_user_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  username text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists instagram_auth_identities_user_id_idx on public.instagram_auth_identities(user_id);
alter table public.instagram_auth_identities enable row level security;
revoke all on public.instagram_auth_identities from anon, authenticated;
grant all on public.instagram_auth_identities to service_role;

create table if not exists public.instagram_auth_pending (
  id uuid primary key default gen_random_uuid(),
  instagram_user_id text not null,
  username text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists instagram_auth_pending_expires_at_idx on public.instagram_auth_pending(expires_at);
alter table public.instagram_auth_pending enable row level security;
revoke all on public.instagram_auth_pending from anon, authenticated;
grant all on public.instagram_auth_pending to service_role;

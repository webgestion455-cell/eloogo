-- Native Expo push tokens are kept separately from Web Push subscriptions.
-- The existing push_subscriptions.endpoint constraint intentionally remains HTTPS-only.
create table if not exists public.expo_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  expo_push_token text not null,
  platform text not null default 'android' check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  constraint expo_push_subscription_identity_unique unique (user_id, tenant_id, expo_push_token)
);

create index if not exists expo_push_subscriptions_tenant_user_idx
  on public.expo_push_subscriptions (tenant_id, user_id);

alter table public.expo_push_subscriptions enable row level security;

drop policy if exists expo_push_subscriptions_self on public.expo_push_subscriptions;
create policy expo_push_subscriptions_self
  on public.expo_push_subscriptions
  for all
  to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.tenant_members tm
      where tm.tenant_id = expo_push_subscriptions.tenant_id
        and tm.user_id = (select auth.uid())
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.tenant_members tm
      where tm.tenant_id = expo_push_subscriptions.tenant_id
        and tm.user_id = (select auth.uid())
    )
  );

grant select, insert, update, delete on public.expo_push_subscriptions to authenticated;

-- Allow each device to manage its own native push subscription without
-- changing the user's shared Web Push preference.
alter table public.expo_push_subscriptions
  add column if not exists is_enabled boolean not null default true;

create index if not exists expo_push_subscriptions_enabled_idx
  on public.expo_push_subscriptions (tenant_id, user_id, is_enabled);

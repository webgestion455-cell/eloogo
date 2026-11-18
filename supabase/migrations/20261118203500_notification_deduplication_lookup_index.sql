create index if not exists notifications_tenant_user_created_idx on public.notifications (tenant_id, user_id, created_at desc);

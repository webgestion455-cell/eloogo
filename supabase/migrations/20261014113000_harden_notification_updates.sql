-- Let users acknowledge notifications without being able to alter notification content or ownership.
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

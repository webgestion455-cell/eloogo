-- Trigger functions are invoked by their attached triggers, not directly through the RPC API.
-- Remove unnecessary callable privileges while preserving trigger execution.
revoke all on function public.touch_eloogo_support_conversation() from public, anon, authenticated;

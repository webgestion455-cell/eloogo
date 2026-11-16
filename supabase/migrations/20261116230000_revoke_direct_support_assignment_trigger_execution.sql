-- This function is attached to a database trigger and must not be callable via PostgREST.
revoke all on function public.notify_eloogo_support_assignment() from public, anon, authenticated;

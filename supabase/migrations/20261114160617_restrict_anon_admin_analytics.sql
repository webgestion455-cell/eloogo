REVOKE ALL ON FUNCTION public.admin_live_message_analytics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_live_message_analytics() TO authenticated;

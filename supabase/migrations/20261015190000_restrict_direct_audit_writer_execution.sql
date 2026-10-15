-- Prevent authenticated clients from forging audit entries through direct RPC calls.
-- SECURITY DEFINER routines owned by postgres can still call this helper internally.
REVOKE EXECUTE ON FUNCTION public.write_audit(uuid, text, text, jsonb) FROM PUBLIC, anon, authenticated;

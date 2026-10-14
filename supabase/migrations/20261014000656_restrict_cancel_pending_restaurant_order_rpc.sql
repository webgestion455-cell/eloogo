-- Keep order cancellation callable only from trusted server-side checkout handlers.
REVOKE ALL ON FUNCTION public.cancel_pending_restaurant_order(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_pending_restaurant_order(uuid, text) TO service_role;

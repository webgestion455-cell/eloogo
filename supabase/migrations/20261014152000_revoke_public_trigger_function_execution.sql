-- Trigger functions are invoked by PostgreSQL triggers, not by clients through PostgREST RPC.
-- Revoke direct execution from public roles to prevent arbitrary trigger-context operations.
REVOKE ALL ON FUNCTION public.apply_restaurant_ingredient_movement() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.consume_restaurant_recipe_stock() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dispatch_notification_after_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dispatch_platform_notification_after_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_order_activity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_platform_contact_message() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_platform_subscription_activity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_platform_tenant_activity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_record_activity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_reservation_activity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_restaurant_pos_payment() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reserve_restaurant_stock_after_order_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_restaurant_table_status_from_reservation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_restaurant_recipe_line_tenant() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_restaurant_recipe_tenant() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_restaurant_table_assignment() FROM PUBLIC, anon, authenticated;

-- This helper is only called by trusted trigger/function code.
REVOKE ALL ON FUNCTION public.refresh_restaurant_table_status(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Orders are created through permission-checked server functions, not by direct RPC callers.
REVOKE ALL ON FUNCTION public.place_order(text, text, text, text, text, text, double precision, double precision, uuid, text, text, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_order(text, text, text, text, text, text, double precision, double precision, uuid, text, text, jsonb, text) TO service_role;

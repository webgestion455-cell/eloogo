-- Trigger functions are invoked by PostgreSQL, not through PostgREST RPC.
-- Remove their unnecessary public EXECUTE grants to shrink the exposed RPC surface.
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
REVOKE ALL ON FUNCTION public.refresh_restaurant_table_status(uuid, uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.apply_restaurant_ingredient_movement() TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_restaurant_recipe_stock() TO service_role;
GRANT EXECUTE ON FUNCTION public.dispatch_notification_after_insert() TO service_role;
GRANT EXECUTE ON FUNCTION public.dispatch_platform_notification_after_insert() TO service_role;
GRANT EXECUTE ON FUNCTION public.notify_order_activity() TO service_role;
GRANT EXECUTE ON FUNCTION public.notify_platform_contact_message() TO service_role;
GRANT EXECUTE ON FUNCTION public.notify_platform_subscription_activity() TO service_role;
GRANT EXECUTE ON FUNCTION public.notify_platform_tenant_activity() TO service_role;
GRANT EXECUTE ON FUNCTION public.notify_record_activity() TO service_role;
GRANT EXECUTE ON FUNCTION public.notify_reservation_activity() TO service_role;
GRANT EXECUTE ON FUNCTION public.record_restaurant_pos_payment() TO service_role;
GRANT EXECUTE ON FUNCTION public.reserve_restaurant_stock_after_order_insert() TO service_role;
GRANT EXECUTE ON FUNCTION public.sync_restaurant_table_status_from_reservation() TO service_role;
GRANT EXECUTE ON FUNCTION public.validate_restaurant_recipe_line_tenant() TO service_role;
GRANT EXECUTE ON FUNCTION public.validate_restaurant_recipe_tenant() TO service_role;
GRANT EXECUTE ON FUNCTION public.validate_restaurant_table_assignment() TO service_role;
GRANT EXECUTE ON FUNCTION public.refresh_restaurant_table_status(uuid, uuid) TO service_role;

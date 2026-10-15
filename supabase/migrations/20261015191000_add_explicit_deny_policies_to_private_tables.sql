-- Explicitly deny API roles on private operational tables.
-- Service-owned SECURITY DEFINER routines continue to perform internal operations.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'email_otps',
    'notification_system_config',
    'order_push_subscriptions',
    'payment_events',
    'restaurant_order_consumptions',
    'restaurant_reservation_rate_limits',
    'student_portal_attempts',
    'tenant_chat_rate_limits',
    'tenant_payment_secrets'
  ] LOOP
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)',
      'deny_client_roles_' || t, t
    );
  END LOOP;
END $$;

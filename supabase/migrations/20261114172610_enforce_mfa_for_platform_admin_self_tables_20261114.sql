-- Require a verified AAL2 admin session for platform-admin notification data.
-- The previous policies checked user_roles directly and bypassed has_role()'s MFA gate.

DROP POLICY IF EXISTS platform_notifications_read_self ON public.platform_notifications;
CREATE POLICY platform_notifications_read_self
ON public.platform_notifications
FOR SELECT TO authenticated
USING (
  user_id = (SELECT auth.uid())
  AND public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
);

DROP POLICY IF EXISTS platform_notifications_update_self ON public.platform_notifications;
CREATE POLICY platform_notifications_update_self
ON public.platform_notifications
FOR UPDATE TO authenticated
USING (
  user_id = (SELECT auth.uid())
  AND public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
)
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
);

DROP POLICY IF EXISTS platform_notification_preferences_self ON public.platform_notification_preferences;
CREATE POLICY platform_notification_preferences_self
ON public.platform_notification_preferences
FOR ALL TO authenticated
USING (
  user_id = (SELECT auth.uid())
  AND public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
)
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
);

DROP POLICY IF EXISTS platform_push_subscriptions_self ON public.platform_push_subscriptions;
CREATE POLICY platform_push_subscriptions_self
ON public.platform_push_subscriptions
FOR ALL TO authenticated
USING (
  user_id = (SELECT auth.uid())
  AND public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
)
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
);

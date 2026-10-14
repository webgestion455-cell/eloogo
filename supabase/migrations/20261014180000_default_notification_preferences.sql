-- New and existing tenant members receive all notification channels by default.
-- Existing explicit opt-outs are preserved; browser push still requires the user's OS/browser permission.
INSERT INTO public.notification_preferences (user_id, tenant_id, email_enabled, push_enabled, in_app_enabled)
SELECT tm.user_id, tm.tenant_id, true, true, true
FROM public.tenant_members tm
JOIN auth.users au ON au.id = tm.user_id
ON CONFLICT (user_id, tenant_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.seed_default_notification_preferences()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM auth.users au WHERE au.id = NEW.user_id) THEN
    INSERT INTO public.notification_preferences (user_id, tenant_id, email_enabled, push_enabled, in_app_enabled)
    VALUES (NEW.user_id, NEW.tenant_id, true, true, true)
    ON CONFLICT (user_id, tenant_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.seed_default_notification_preferences() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS seed_notification_preferences_for_member ON public.tenant_members;
CREATE TRIGGER seed_notification_preferences_for_member
AFTER INSERT ON public.tenant_members
FOR EACH ROW
EXECUTE FUNCTION public.seed_default_notification_preferences();

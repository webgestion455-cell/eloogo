-- Separate Support-only inbox authorization from general ElooGo staff notifications.
CREATE OR REPLACE FUNCTION public.claim_platform_support()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog','public'
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.has_role(auth.uid(),'admin'::public.app_role)
    OR EXISTS (
      SELECT 1 FROM public.platform_staff ps
      WHERE ps.user_id=auth.uid() AND ps.active=true
        AND ('support.manage'=ANY(ps.permissions)
          OR ps.department='support'
          OR 'support'=ANY(ps.departments))
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.claim_platform_staff()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog','public'
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.has_role(auth.uid(),'admin'::public.app_role)
    OR EXISTS(SELECT 1 FROM public.platform_staff ps WHERE ps.user_id=auth.uid() AND ps.active=true)
  );
$$;
REVOKE ALL ON FUNCTION public.claim_platform_staff() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.claim_platform_staff() TO authenticated,service_role;

DROP POLICY IF EXISTS platform_notification_preferences_self ON public.platform_notification_preferences;
CREATE POLICY platform_notification_preferences_self ON public.platform_notification_preferences
FOR ALL TO authenticated
USING (user_id=(SELECT auth.uid()) AND public.claim_platform_staff())
WITH CHECK (user_id=(SELECT auth.uid()) AND public.claim_platform_staff());

DROP POLICY IF EXISTS platform_notifications_read_self ON public.platform_notifications;
CREATE POLICY platform_notifications_read_self ON public.platform_notifications
FOR SELECT TO authenticated
USING (user_id=(SELECT auth.uid()) AND public.claim_platform_staff());

DROP POLICY IF EXISTS platform_notifications_update_self ON public.platform_notifications;
CREATE POLICY platform_notifications_update_self ON public.platform_notifications
FOR UPDATE TO authenticated
USING (user_id=(SELECT auth.uid()) AND public.claim_platform_staff())
WITH CHECK (user_id=(SELECT auth.uid()) AND public.claim_platform_staff());

DROP POLICY IF EXISTS platform_push_subscriptions_self ON public.platform_push_subscriptions;
CREATE POLICY platform_push_subscriptions_self ON public.platform_push_subscriptions
FOR ALL TO authenticated
USING (user_id=(SELECT auth.uid()) AND public.claim_platform_staff())
WITH CHECK (user_id=(SELECT auth.uid()) AND public.claim_platform_staff());

CREATE OR REPLACE FUNCTION public.notify_platform_workflow_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $$
DECLARE v_item public.platform_work_items%rowtype;
  v_department text; v_target text;
BEGIN
  SELECT * INTO v_item FROM public.platform_work_items WHERE id=NEW.work_item_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  v_department:=coalesce(NEW.from_department,v_item.current_department);
  v_target:=coalesce(NEW.to_department,v_item.current_department);
  WITH recipients AS (
    SELECT s.user_id FROM public.platform_staff s
      WHERE s.active AND NEW.event_type='created' AND v_target=ANY(s.departments)
    UNION SELECT d.head_user_id FROM public.platform_departments d
      WHERE NEW.event_type IN ('created','assigned','status_changed','approved','rejected','note_added')
        AND d.code=v_department AND d.head_user_id IS NOT NULL
    UNION SELECT NEW.to_assignee
      WHERE NEW.event_type IN ('assigned','transfer_accepted') AND NEW.to_assignee IS NOT NULL
    UNION SELECT s.user_id FROM public.platform_staff s
      WHERE s.active AND NEW.event_type='transfer_requested' AND v_target=ANY(s.departments)
    UNION SELECT NEW.from_assignee
      WHERE NEW.event_type IN ('transfer_requested','transfer_accepted','transfer_rejected')
        AND NEW.from_assignee IS NOT NULL
    UNION SELECT d.head_user_id FROM public.platform_departments d
      WHERE NEW.event_type IN ('transfer_requested','transfer_accepted','transfer_rejected')
        AND d.code IN (v_department,v_target) AND d.head_user_id IS NOT NULL
    UNION SELECT s.user_id FROM public.platform_staff s
      WHERE s.active AND NEW.event_type='transfer_accepted' AND v_target=ANY(s.departments)
    UNION SELECT s.user_id FROM public.platform_staff s
      WHERE s.active AND NEW.event_type='escalated' AND v_department=ANY(s.departments)
    UNION SELECT v_item.assigned_to
      WHERE NEW.event_type IN ('status_changed','approved','rejected','escalated','note_added')
        AND v_item.assigned_to IS NOT NULL
    UNION SELECT v_item.created_by
      WHERE NEW.event_type<>'created' AND v_item.created_by IS NOT NULL
  )
  INSERT INTO public.platform_notifications(user_id,event_key,title,body,action_url)
  SELECT DISTINCT r.user_id,
    'support.workflow.'||NEW.event_type||'.'||NEW.id::text,
    CASE NEW.event_type
      WHEN 'created' THEN 'Nouveau dossier dans votre département'
      WHEN 'assigned' THEN 'Un dossier vous a été attribué'
      WHEN 'transfer_requested' THEN 'Nouveau transfert à examiner'
      WHEN 'transfer_accepted' THEN 'Transfert de dossier accepté'
      WHEN 'transfer_rejected' THEN 'Transfert de dossier refusé'
      WHEN 'approved' THEN 'Résolution validée'
      WHEN 'rejected' THEN 'Résolution renvoyée pour correction'
      WHEN 'escalated' THEN 'Escalade opérationnelle'
      WHEN 'note_added' THEN 'Mise à jour sur un dossier'
      ELSE 'Mise à jour d’un dossier'
    END,
    left('Dossier #'||v_item.reference_no::text||' · '||v_item.title||' · '||
      coalesce(nullif(NEW.note,''),'Une action est requise dans votre espace départemental.'),400),
    '/staff?section=department&department='||coalesce(NEW.to_department,NEW.from_department,v_item.current_department)||
      '&workItem='||NEW.work_item_id::text
  FROM recipients r
  LEFT JOIN public.platform_notification_preferences pref ON pref.user_id=r.user_id
  WHERE r.user_id IS NOT NULL
    AND r.user_id<>coalesce(NEW.actor_id,'00000000-0000-0000-0000-000000000000'::uuid)
    AND coalesce(pref.in_app_enabled,true);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_platform_workflow_event() FROM PUBLIC,anon,authenticated;

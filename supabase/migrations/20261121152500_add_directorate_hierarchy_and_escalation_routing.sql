CREATE TABLE IF NOT EXISTS public.platform_directorates (
  code text PRIMARY KEY,
  name text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  head_user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.platform_directorates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_directorates_admin_read ON public.platform_directorates;
CREATE POLICY platform_directorates_admin_read ON public.platform_directorates
FOR SELECT TO authenticated USING (public.has_role((SELECT auth.uid()),'admin'));
INSERT INTO public.platform_directorates(code,name,description) VALUES
 ('general','Direction générale','Gouvernance, stratégie, arbitrages et fonctions de direction'),
 ('operations','Direction des opérations','Exécution des services, accompagnement et qualité opérationnelle'),
 ('risk_compliance','Direction des risques et de la conformité','Cybersécurité, conformité et contrôle interne'),
 ('systems_product','Direction des systèmes et du produit','Infrastructure, systèmes, qualité technique et évolution produit'),
 ('commercial','Direction commerciale','Développement commercial, acquisition et partenariats'),
 ('human_resources','Direction des ressources humaines','Administration du personnel, recrutement et gestion des talents')
ON CONFLICT(code) DO UPDATE SET name=excluded.name,description=excluded.description,updated_at=now();
UPDATE public.platform_departments SET parent_name='Direction des ressources humaines',updated_at=now()
WHERE code='human_resources';

CREATE OR REPLACE FUNCTION public.admin_list_platform_directorates()
RETURNS TABLE(code text,name text,description text,head_user_id uuid,department_codes text[])
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 RETURN QUERY
 SELECT d.code,d.name,d.description,d.head_user_id,
   coalesce(array_agg(p.code ORDER BY p.name) FILTER(WHERE p.code IS NOT NULL),'{}'::text[])
 FROM public.platform_directorates d
 LEFT JOIN public.platform_departments p ON p.parent_name=d.name AND p.active
 WHERE d.active GROUP BY d.code,d.name,d.description,d.head_user_id ORDER BY d.name;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_platform_directorate_head(p_directorate text,p_head uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $$
DECLARE v_name text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 SELECT name INTO v_name FROM public.platform_directorates WHERE code=p_directorate AND active;
 IF v_name IS NULL THEN RAISE EXCEPTION 'directorate_not_found' USING errcode='P0002'; END IF;
 IF p_head IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM public.platform_staff s JOIN public.platform_departments d ON d.code=ANY(s.departments)
   WHERE s.user_id=p_head AND s.active AND d.parent_name=v_name
 ) THEN RAISE EXCEPTION 'director_not_authorized_for_directorate' USING errcode='42501'; END IF;
 UPDATE public.platform_directorates SET head_user_id=p_head,updated_at=now() WHERE code=p_directorate;
 INSERT INTO public.platform_audit_logs(actor_id,action,details)
 VALUES(auth.uid(),'platform.directorate_head_updated',jsonb_build_object('directorate',p_directorate,'head_assigned',p_head IS NOT NULL));
 RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_list_platform_directorates() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_list_platform_directorates() TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.admin_set_platform_directorate_head(text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_set_platform_directorate_head(text,uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.notify_platform_workflow_event()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $$
DECLARE v_item public.platform_work_items%rowtype; v_department text; v_target text;
BEGIN
 SELECT * INTO v_item FROM public.platform_work_items WHERE id=NEW.work_item_id;
 IF NOT FOUND THEN RETURN NEW; END IF;
 v_department:=coalesce(NEW.from_department,v_item.current_department);
 v_target:=coalesce(NEW.to_department,v_item.current_department);
 WITH recipients AS (
   SELECT s.user_id FROM public.platform_staff s
    WHERE s.active AND NEW.event_type='created' AND v_target=ANY(s.departments)
   UNION SELECT d.head_user_id FROM public.platform_departments d
    WHERE NEW.event_type IN ('created','assigned','status_changed','approved','rejected','note_added','escalated')
      AND d.code=v_department AND d.head_user_id IS NOT NULL
   UNION SELECT dir.head_user_id FROM public.platform_directorates dir
    WHERE dir.active AND dir.head_user_id IS NOT NULL AND (
      (NEW.event_type IN ('created','assigned','status_changed','approved','rejected','note_added','escalated')
        AND dir.name=(SELECT parent_name FROM public.platform_departments WHERE code=v_department))
      OR (NEW.event_type IN ('transfer_requested','transfer_accepted','transfer_rejected')
        AND dir.name IN (
          (SELECT parent_name FROM public.platform_departments WHERE code=v_department),
          (SELECT parent_name FROM public.platform_departments WHERE code=v_target)
        ))
    )
   UNION SELECT NEW.to_assignee WHERE NEW.event_type IN ('assigned','transfer_accepted') AND NEW.to_assignee IS NOT NULL
   UNION SELECT s.user_id FROM public.platform_staff s WHERE s.active AND NEW.event_type='transfer_requested' AND v_target=ANY(s.departments)
   UNION SELECT NEW.from_assignee WHERE NEW.event_type IN ('transfer_requested','transfer_accepted','transfer_rejected') AND NEW.from_assignee IS NOT NULL
   UNION SELECT d.head_user_id FROM public.platform_departments d
    WHERE NEW.event_type IN ('transfer_requested','transfer_accepted','transfer_rejected')
      AND d.code IN (v_department,v_target) AND d.head_user_id IS NOT NULL
   UNION SELECT s.user_id FROM public.platform_staff s WHERE s.active AND NEW.event_type='transfer_accepted' AND v_target=ANY(s.departments)
   UNION SELECT s.user_id FROM public.platform_staff s WHERE s.active AND NEW.event_type='escalated' AND v_department=ANY(s.departments)
   UNION SELECT v_item.assigned_to WHERE NEW.event_type IN ('status_changed','approved','rejected','escalated','note_added') AND v_item.assigned_to IS NOT NULL
   UNION SELECT v_item.created_by WHERE NEW.event_type<>'created' AND v_item.created_by IS NOT NULL
 )
 INSERT INTO public.platform_notifications(user_id,event_key,title,body,action_url)
 SELECT DISTINCT r.user_id,'support.workflow.'||NEW.event_type||'.'||NEW.id::text,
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
    ELSE 'Mise à jour d’un dossier' END,
   left('Dossier #'||v_item.reference_no::text||' · '||v_item.title||' · '||
     coalesce(nullif(NEW.note,''),'Une action est requise dans votre espace départemental.'),400),
   '/staff?section=department&department='||coalesce(NEW.to_department,NEW.from_department,v_item.current_department)||'&workItem='||NEW.work_item_id::text
 FROM recipients r LEFT JOIN public.platform_notification_preferences pref ON pref.user_id=r.user_id
 WHERE r.user_id IS NOT NULL AND r.user_id<>coalesce(NEW.actor_id,'00000000-0000-0000-0000-000000000000'::uuid)
   AND coalesce(pref.in_app_enabled,true);
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_platform_workflow_event() FROM PUBLIC,anon,authenticated;

-- Enterprise-wide ElooGo workflow: departments, work items, secure handoffs, audit trail.
CREATE TABLE IF NOT EXISTS public.platform_departments (
  code text PRIMARY KEY, name text NOT NULL, parent_name text, description text NOT NULL DEFAULT '',
  head_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  sla_hours integer NOT NULL DEFAULT 24 CHECK (sla_hours BETWEEN 1 AND 720),
  active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.platform_departments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_departments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.platform_departments TO authenticated;
INSERT INTO public.platform_departments(code,name,parent_name,description,sla_hours) VALUES
('support','Support client & assistance','Direction des opérations','Prise en charge des demandes, incidents et assistance',8),
('customer_success','Expérience & réussite client','Direction des opérations','Accompagnement, satisfaction, fidélisation',24),
('security','Cybersécurité & anti-phishing','Direction des risques et de la conformité','Détection, investigation et réponse aux menaces',4),
('compliance','Conformité & contrôle interne','Direction des risques et de la conformité','Conformité, contrôles et validations',24),
('technical','Support technique & infrastructure','Direction des systèmes et du produit','Incidents techniques, disponibilité et infrastructure',4),
('product','Produit & innovation','Direction des systèmes et du produit','Qualité produit, évolutions et innovation',72),
('finance','Direction financière & comptabilité','Direction générale','Suivi financier et contrôle comptable',24),
('operations','Opérations & administration plateforme','Direction des opérations','Coordination et administration opérationnelle',8),
('planning','Planification & gestion de projets','Direction générale','Portefeuille projets, priorités et échéances',48),
('communications','Communication institutionnelle & relations publiques','Direction générale','Communication officielle et relations publiques',48),
('marketing','Marketing & acquisition','Direction commerciale','Acquisition, campagnes et visibilité',48),
('sales_partnerships','Développement commercial & partenariats','Direction commerciale','Développement commercial et partenariats',48),
('human_resources','Ressources humaines & administration du personnel','Direction générale','Administration du personnel et organisation interne',48),
('recruitment','Recrutement & gestion des talents','Direction des ressources humaines','Candidatures, recrutement et intégration',72)
ON CONFLICT(code) DO UPDATE SET name=excluded.name,parent_name=excluded.parent_name,description=excluded.description,sla_hours=excluded.sla_hours,updated_at=now();

CREATE TABLE IF NOT EXISTS public.platform_work_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reference_no bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
 title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 3 AND 180), description text NOT NULL DEFAULT '',
 category text NOT NULL DEFAULT 'general', priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','critical')),
 status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','transfer_pending','awaiting_approval','resolved','closed','rejected')),
 current_department text NOT NULL REFERENCES public.platform_departments(code), target_department text REFERENCES public.platform_departments(code),
 assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL, created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 due_at timestamptz, escalation_level smallint NOT NULL DEFAULT 0 CHECK (escalation_level BETWEEN 0 AND 5),
 approval_required boolean NOT NULL DEFAULT false, approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 resolution_note text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz
);
CREATE INDEX IF NOT EXISTS platform_work_items_queue_idx ON public.platform_work_items(status,current_department,priority,created_at DESC);
CREATE INDEX IF NOT EXISTS platform_work_items_assignee_idx ON public.platform_work_items(assigned_to,status,updated_at DESC);
ALTER TABLE public.platform_work_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_work_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.platform_work_items TO authenticated;

CREATE TABLE IF NOT EXISTS public.platform_workflow_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), work_item_id uuid NOT NULL REFERENCES public.platform_work_items(id) ON DELETE CASCADE,
 actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 event_type text NOT NULL CHECK (event_type IN ('created','assigned','transfer_requested','transfer_accepted','transfer_rejected','status_changed','approved','rejected','escalated','note_added')),
 from_department text REFERENCES public.platform_departments(code), to_department text REFERENCES public.platform_departments(code),
 from_assignee uuid REFERENCES auth.users(id) ON DELETE SET NULL, to_assignee uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 note text NOT NULL DEFAULT '', metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS platform_workflow_events_item_idx ON public.platform_workflow_events(work_item_id,created_at DESC);
ALTER TABLE public.platform_workflow_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_workflow_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.platform_workflow_events TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_workflow_can_access(p_department text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
 SELECT auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin') OR EXISTS(
  SELECT 1 FROM public.platform_staff s WHERE s.user_id=auth.uid() AND s.active=true AND p_department=ANY(s.departments)));
$$;
REVOKE ALL ON FUNCTION public.platform_workflow_can_access(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_workflow_can_access(text) TO authenticated;
CREATE POLICY platform_departments_staff_read ON public.platform_departments FOR SELECT TO authenticated
USING (public.has_role(auth.uid(),'admin') OR EXISTS(SELECT 1 FROM public.platform_staff s WHERE s.user_id=auth.uid() AND s.active=true));
CREATE POLICY platform_work_items_scoped_read ON public.platform_work_items FOR SELECT TO authenticated
USING (public.platform_workflow_can_access(current_department) OR (target_department IS NOT NULL AND public.platform_workflow_can_access(target_department)));
CREATE POLICY platform_workflow_events_scoped_read ON public.platform_workflow_events FOR SELECT TO authenticated
USING (EXISTS(SELECT 1 FROM public.platform_work_items w WHERE w.id=work_item_id AND
 (public.platform_workflow_can_access(w.current_department) OR (w.target_department IS NOT NULL AND public.platform_workflow_can_access(w.target_department)))));

CREATE OR REPLACE FUNCTION public.platform_create_work_item(p_title text,p_description text,p_department text,p_priority text DEFAULT 'normal',p_assignee uuid DEFAULT NULL,p_due_at timestamptz DEFAULT NULL,p_approval_required boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE v_id uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.platform_workflow_can_access(p_department) THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 IF p_priority NOT IN ('low','normal','high','critical') THEN RAISE EXCEPTION 'invalid_priority' USING errcode='22023'; END IF;
 IF p_assignee IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.platform_staff s WHERE s.user_id=p_assignee AND s.active AND p_department=ANY(s.departments)) THEN RAISE EXCEPTION 'assignee_not_authorized' USING errcode='42501'; END IF;
 INSERT INTO public.platform_work_items(title,description,current_department,priority,assigned_to,created_by,due_at,approval_required,status)
 VALUES(left(trim(p_title),180),left(coalesce(p_description,''),10000),p_department,p_priority,p_assignee,auth.uid(),p_due_at,p_approval_required,CASE WHEN p_assignee IS NULL THEN 'open' ELSE 'in_progress' END) RETURNING id INTO v_id;
 INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,to_department,to_assignee,note) VALUES(v_id,auth.uid(),'created',p_department,p_assignee,'Dossier créé');
 RETURN v_id;
END; $$;
REVOKE ALL ON FUNCTION public.platform_create_work_item(text,text,text,text,uuid,timestamptz,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_create_work_item(text,text,text,text,uuid,timestamptz,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_request_work_transfer(p_work_item uuid,p_target_department text,p_note text DEFAULT '')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE v public.platform_work_items%rowtype;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 SELECT * INTO v FROM public.platform_work_items WHERE id=p_work_item FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'work_item_not_found' USING errcode='P0002'; END IF;
 IF p_target_department=v.current_department OR NOT EXISTS(SELECT 1 FROM public.platform_departments WHERE code=p_target_department AND active) THEN RAISE EXCEPTION 'invalid_target_department' USING errcode='22023'; END IF;
 UPDATE public.platform_work_items SET target_department=p_target_department,status='transfer_pending',updated_at=now() WHERE id=p_work_item;
 INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,from_assignee,note)
 VALUES(p_work_item,auth.uid(),'transfer_requested',v.current_department,p_target_department,v.assigned_to,left(coalesce(p_note,''),2000));
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.platform_request_work_transfer(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_request_work_transfer(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_respond_work_transfer(p_work_item uuid,p_accept boolean,p_assignee uuid DEFAULT NULL,p_note text DEFAULT '')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE v public.platform_work_items%rowtype;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode='42501'; END IF;
 SELECT * INTO v FROM public.platform_work_items WHERE id=p_work_item FOR UPDATE;
 IF NOT FOUND OR v.status<>'transfer_pending' OR v.target_department IS NULL THEN RAISE EXCEPTION 'transfer_not_pending' USING errcode='22023'; END IF;
 IF NOT public.platform_workflow_can_access(v.target_department) THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 IF p_assignee IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.platform_staff s WHERE s.user_id=p_assignee AND s.active AND v.target_department=ANY(s.departments)) THEN RAISE EXCEPTION 'assignee_not_authorized' USING errcode='42501'; END IF;
 IF p_accept THEN
  UPDATE public.platform_work_items SET current_department=v.target_department,target_department=NULL,assigned_to=p_assignee,status=CASE WHEN p_assignee IS NULL THEN 'open' ELSE 'in_progress' END,updated_at=now() WHERE id=p_work_item;
  INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,from_assignee,to_assignee,note)
  VALUES(p_work_item,auth.uid(),'transfer_accepted',v.current_department,v.target_department,v.assigned_to,p_assignee,left(coalesce(p_note,''),2000));
 ELSE
  UPDATE public.platform_work_items SET target_department=NULL,status='open',assigned_to=NULL,updated_at=now() WHERE id=p_work_item;
  INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,from_assignee,note)
  VALUES(p_work_item,auth.uid(),'transfer_rejected',v.current_department,v.target_department,v.assigned_to,left(coalesce(p_note,''),2000));
 END IF;
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.platform_respond_work_transfer(uuid,boolean,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_respond_work_transfer(uuid,boolean,uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_update_work_item(p_work_item uuid,p_status text,p_note text DEFAULT '',p_escalate boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE v public.platform_work_items%rowtype; v_status text:=p_status;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode='42501'; END IF;
 SELECT * INTO v FROM public.platform_work_items WHERE id=p_work_item FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'work_item_not_found' USING errcode='P0002'; END IF;
 IF NOT public.platform_workflow_can_access(v.current_department) THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 IF p_escalate THEN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'admin_required_for_escalation' USING errcode='42501'; END IF;
  UPDATE public.platform_work_items SET escalation_level=least(escalation_level+1,5),updated_at=now() WHERE id=p_work_item;
  INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,note,metadata)
  VALUES(p_work_item,auth.uid(),'escalated',v.current_department,v.current_department,left(coalesce(p_note,''),2000),jsonb_build_object('level',least(v.escalation_level+1,5)));
  RETURN true;
 END IF;
 IF v_status NOT IN ('open','in_progress','awaiting_approval','resolved','closed','rejected') THEN RAISE EXCEPTION 'invalid_status' USING errcode='22023'; END IF;
 IF v_status IN ('resolved','closed') AND v.approval_required AND v.approved_by IS NULL THEN
  UPDATE public.platform_work_items SET status='awaiting_approval',resolution_note=left(coalesce(p_note,''),2000),updated_at=now() WHERE id=p_work_item;
  INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,note) VALUES(p_work_item,auth.uid(),'status_changed',v.current_department,v.current_department,'Résolution soumise à validation hiérarchique');
 ELSE
  UPDATE public.platform_work_items SET status=v_status,resolution_note=CASE WHEN p_note<>'' THEN left(p_note,2000) ELSE resolution_note END,updated_at=now(),resolved_at=CASE WHEN v_status IN ('resolved','closed') THEN now() ELSE NULL END WHERE id=p_work_item;
  INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,note) VALUES(p_work_item,auth.uid(),'status_changed',v.current_department,v.current_department,left(coalesce(p_note,''),2000));
 END IF;
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.platform_update_work_item(uuid,text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_update_work_item(uuid,text,text,boolean) TO authenticated;

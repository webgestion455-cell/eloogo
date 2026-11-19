-- Department head assignment and approval guard for ElooGo workflow.
CREATE OR REPLACE FUNCTION public.admin_set_platform_department_head(p_department text,p_head uuid,p_sla_hours integer DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.platform_departments WHERE code=p_department AND active) THEN RAISE EXCEPTION 'department_not_found' USING errcode='P0002'; END IF;
 IF p_head IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.platform_staff s WHERE s.user_id=p_head AND s.active AND p_department=ANY(s.departments)) THEN RAISE EXCEPTION 'head_not_authorized' USING errcode='42501'; END IF;
 UPDATE public.platform_departments SET head_user_id=p_head,sla_hours=coalesce(p_sla_hours,sla_hours),updated_at=now() WHERE code=p_department;
 INSERT INTO public.platform_audit_logs(actor_id,action,details) VALUES(auth.uid(),'platform.department_head_updated',jsonb_build_object('department',p_department,'head_assigned',p_head IS NOT NULL));
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.admin_set_platform_department_head(text,uuid,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_set_platform_department_head(text,uuid,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_approve_work_item(p_work_item uuid,p_approve boolean,p_note text DEFAULT '')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE v public.platform_work_items%rowtype; v_head uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode='42501'; END IF;
 SELECT * INTO v FROM public.platform_work_items WHERE id=p_work_item FOR UPDATE;
 IF NOT FOUND OR v.status<>'awaiting_approval' THEN RAISE EXCEPTION 'approval_not_pending' USING errcode='22023'; END IF;
 SELECT head_user_id INTO v_head FROM public.platform_departments WHERE code=v.current_department;
 IF NOT (public.has_role(auth.uid(),'admin') OR v_head=auth.uid()) THEN RAISE EXCEPTION 'department_head_or_admin_required' USING errcode='42501'; END IF;
 UPDATE public.platform_work_items SET status=CASE WHEN p_approve THEN 'resolved' ELSE 'in_progress' END,approved_by=CASE WHEN p_approve THEN auth.uid() ELSE NULL END,resolved_at=CASE WHEN p_approve THEN now() ELSE NULL END,updated_at=now() WHERE id=p_work_item;
 INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,note)
 VALUES(p_work_item,auth.uid(),CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,v.current_department,v.current_department,left(coalesce(p_note,''),2000));
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.platform_approve_work_item(uuid,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_approve_work_item(uuid,boolean,text) TO authenticated;

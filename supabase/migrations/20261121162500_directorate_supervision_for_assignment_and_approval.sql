CREATE OR REPLACE FUNCTION public.platform_can_manage_department(p_department text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $$
 SELECT auth.uid() IS NOT NULL AND (
   public.has_role(auth.uid(),'admin')
   OR EXISTS(SELECT 1 FROM public.platform_departments d WHERE d.code=p_department AND d.head_user_id=auth.uid())
   OR EXISTS(
     SELECT 1 FROM public.platform_departments d
     JOIN public.platform_directorates dir ON dir.name=d.parent_name AND dir.active
     WHERE d.code=p_department AND dir.head_user_id=auth.uid()
   )
 );
$$;

CREATE OR REPLACE FUNCTION public.platform_assign_work_item(p_work_item uuid,p_assignee uuid,p_note text DEFAULT '')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $$
DECLARE v public.platform_work_items%rowtype;
BEGIN
 IF auth.uid() IS NULL OR p_assignee IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode='42501'; END IF;
 SELECT * INTO v FROM public.platform_work_items WHERE id=p_work_item FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'work_item_not_found' USING errcode='P0002'; END IF;
 IF NOT public.platform_workflow_can_access(v.current_department) THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 IF p_assignee<>auth.uid() AND NOT public.platform_can_manage_department(v.current_department) THEN
   RAISE EXCEPTION 'department_or_directorate_head_required_to_assign_colleague' USING errcode='42501';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.platform_staff s WHERE s.user_id=p_assignee AND s.active AND v.current_department=ANY(s.departments)) THEN
   RAISE EXCEPTION 'assignee_not_authorized' USING errcode='42501';
 END IF;
 UPDATE public.platform_work_items SET assigned_to=p_assignee,status='in_progress',updated_at=now() WHERE id=p_work_item;
 INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,from_assignee,to_assignee,note)
 VALUES(p_work_item,auth.uid(),'assigned',v.current_department,v.current_department,v.assigned_to,p_assignee,left(coalesce(p_note,''),2000));
 RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_approve_work_item(p_work_item uuid,p_approve boolean,p_note text DEFAULT '')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $$
DECLARE v public.platform_work_items%rowtype; v_is_admin boolean; v_can_approve boolean;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode='42501'; END IF;
 IF p_approve IS NULL THEN RAISE EXCEPTION 'invalid_approval_decision' USING errcode='22023'; END IF;
 SELECT * INTO v FROM public.platform_work_items WHERE id=p_work_item FOR UPDATE;
 IF NOT FOUND OR v.status<>'awaiting_approval' OR NOT v.approval_required THEN RAISE EXCEPTION 'approval_not_pending' USING errcode='22023'; END IF;
 v_is_admin:=public.has_role(auth.uid(),'admin');
 v_can_approve:=public.platform_can_manage_department(v.current_department);
 IF NOT (v_is_admin OR v_can_approve) THEN RAISE EXCEPTION 'department_or_directorate_head_or_admin_required' USING errcode='42501'; END IF;
 IF NOT v_is_admin AND (auth.uid()=v.created_by OR auth.uid()=v.assigned_to) THEN RAISE EXCEPTION 'self_approval_not_allowed' USING errcode='42501'; END IF;
 IF NOT p_approve AND char_length(trim(coalesce(p_note,'')))<3 THEN RAISE EXCEPTION 'rejection_reason_required' USING errcode='22023'; END IF;
 UPDATE public.platform_work_items SET status=CASE WHEN p_approve THEN 'resolved' ELSE 'in_progress' END,
   approved_by=CASE WHEN p_approve THEN auth.uid() ELSE NULL END,
   resolved_at=CASE WHEN p_approve THEN now() ELSE NULL END,updated_at=now()
 WHERE id=p_work_item;
 INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,note)
 VALUES(p_work_item,auth.uid(),CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,v.current_department,v.current_department,left(coalesce(p_note,''),2000));
 RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_can_manage_department(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_can_manage_department(text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.platform_assign_work_item(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_assign_work_item(uuid,uuid,text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.platform_approve_work_item(uuid,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_approve_work_item(uuid,boolean,text) TO authenticated,service_role;

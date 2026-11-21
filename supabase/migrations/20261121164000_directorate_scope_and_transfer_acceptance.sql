CREATE OR REPLACE FUNCTION public.platform_workflow_can_access(p_department text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $$
 SELECT auth.uid() IS NOT NULL AND (
   public.has_role(auth.uid(),'admin')
   OR EXISTS(SELECT 1 FROM public.platform_staff s WHERE s.user_id=auth.uid() AND s.active=true AND p_department=ANY(s.departments))
   OR EXISTS(
     SELECT 1 FROM public.platform_departments d
     JOIN public.platform_directorates dir ON dir.name=d.parent_name AND dir.active
     WHERE d.code=p_department AND dir.head_user_id=auth.uid()
   )
 );
$$;

CREATE OR REPLACE FUNCTION public.my_platform_staff_profile()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog','public'
AS $$
 SELECT jsonb_build_object(
   'department',s.department,
   'departments',(
     SELECT coalesce(array_agg(DISTINCT dept_code ORDER BY dept_code),'{}'::text[])
     FROM (
       SELECT unnest(s.departments) AS dept_code
       UNION
       SELECT d.code FROM public.platform_departments d
       JOIN public.platform_directorates dir ON dir.name=d.parent_name AND dir.active
       WHERE dir.head_user_id=s.user_id AND d.active
     ) visible_departments
   ),
   'permissions',s.permissions,'active',s.active
 )
 FROM public.platform_staff s WHERE s.user_id=auth.uid() AND s.active=true;
$$;

CREATE OR REPLACE FUNCTION public.platform_respond_work_transfer(p_work_item uuid,p_accept boolean,p_assignee uuid DEFAULT NULL,p_note text DEFAULT '')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $$
DECLARE v public.platform_work_items%rowtype; v_sla integer; v_admin boolean; v_can_manage boolean;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode='42501'; END IF;
 SELECT * INTO v FROM public.platform_work_items WHERE id=p_work_item FOR UPDATE;
 IF NOT FOUND OR v.status<>'transfer_pending' OR v.target_department IS NULL THEN RAISE EXCEPTION 'transfer_not_pending' USING errcode='22023'; END IF;
 IF NOT public.platform_workflow_can_access(v.target_department) THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 v_admin:=public.has_role(auth.uid(),'admin');
 v_can_manage:=public.platform_can_manage_department(v.target_department);
 IF p_accept AND NOT v_admin AND p_assignee IS DISTINCT FROM auth.uid() AND NOT v_can_manage THEN
   RAISE EXCEPTION 'self_assignment_or_target_department_head_required' USING errcode='42501';
 END IF;
 IF NOT p_accept AND p_assignee IS NOT NULL THEN RAISE EXCEPTION 'invalid_transfer_response' USING errcode='22023'; END IF;
 IF p_assignee IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.platform_staff s WHERE s.user_id=p_assignee AND s.active AND v.target_department=ANY(s.departments)) THEN
   RAISE EXCEPTION 'assignee_not_authorized' USING errcode='42501';
 END IF;
 IF p_accept AND p_assignee IS NULL AND NOT (v_admin OR v_can_manage) THEN RAISE EXCEPTION 'target_department_head_required' USING errcode='42501'; END IF;
 IF p_accept THEN
   SELECT sla_hours INTO v_sla FROM public.platform_departments WHERE code=v.target_department AND active;
   IF v_sla IS NULL THEN RAISE EXCEPTION 'target_department_not_found' USING errcode='P0002'; END IF;
   UPDATE public.platform_work_items SET current_department=v.target_department,target_department=NULL,assigned_to=p_assignee,
     status=CASE WHEN p_assignee IS NULL THEN 'open' ELSE 'in_progress' END,
     due_at=now()+make_interval(hours=>v_sla),escalation_level=0,approved_by=NULL,resolved_at=NULL,updated_at=now()
   WHERE id=p_work_item;
   INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,from_assignee,to_assignee,note)
   VALUES(p_work_item,auth.uid(),'transfer_accepted',v.current_department,v.target_department,v.assigned_to,p_assignee,left(coalesce(p_note,''),2000));
 ELSE
   UPDATE public.platform_work_items SET target_department=NULL,status='open',assigned_to=NULL,updated_at=now() WHERE id=p_work_item;
   INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,from_assignee,note)
   VALUES(p_work_item,auth.uid(),'transfer_rejected',v.current_department,v.target_department,v.assigned_to,left(coalesce(p_note,''),2000));
 END IF;
 RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_workflow_can_access(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_workflow_can_access(text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.my_platform_staff_profile() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.my_platform_staff_profile() TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.platform_respond_work_transfer(uuid,boolean,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_respond_work_transfer(uuid,boolean,uuid,text) TO authenticated,service_role;

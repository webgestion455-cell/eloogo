CREATE OR REPLACE FUNCTION public.platform_respond_work_transfer(p_work_item uuid,p_accept boolean,p_assignee uuid DEFAULT NULL,p_note text DEFAULT '')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $$
DECLARE v public.platform_work_items%rowtype; v_sla integer;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode='42501'; END IF;
 SELECT * INTO v FROM public.platform_work_items WHERE id=p_work_item FOR UPDATE;
 IF NOT FOUND OR v.status<>'transfer_pending' OR v.target_department IS NULL THEN RAISE EXCEPTION 'transfer_not_pending' USING errcode='22023'; END IF;
 IF NOT public.platform_workflow_can_access(v.target_department) THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 IF p_accept AND NOT public.has_role(auth.uid(),'admin') AND p_assignee IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'self_assignment_only' USING errcode='42501'; END IF;
 IF NOT p_accept AND p_assignee IS NOT NULL THEN RAISE EXCEPTION 'invalid_transfer_response' USING errcode='22023'; END IF;
 IF p_assignee IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.platform_staff s WHERE s.user_id=p_assignee AND s.active AND v.target_department=ANY(s.departments)) THEN RAISE EXCEPTION 'assignee_not_authorized' USING errcode='42501'; END IF;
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

CREATE OR REPLACE FUNCTION public.dispatch_platform_workflow_escalations()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $$
DECLARE v record; v_level integer; v_count integer:=0; v_sla integer;
BEGIN
 FOR v IN
   SELECT w.id,w.title,w.current_department,w.due_at,w.escalation_level,d.sla_hours
   FROM public.platform_work_items w JOIN public.platform_departments d ON d.code=w.current_department
   WHERE w.status IN ('open','in_progress','awaiting_approval') AND w.due_at IS NOT NULL
     AND w.due_at<now() AND w.escalation_level<5
   ORDER BY w.due_at LIMIT 250 FOR UPDATE OF w SKIP LOCKED
 LOOP
   v_level:=least(5,1+floor(extract(epoch from (now()-v.due_at))/(greatest(v.sla_hours,1)*3600))::integer);
   IF v_level<=v.escalation_level THEN CONTINUE; END IF;
   UPDATE public.platform_work_items SET escalation_level=v_level,updated_at=now() WHERE id=v.id;
   INSERT INTO public.platform_workflow_events(work_item_id,event_type,from_department,to_department,note,metadata)
   VALUES(v.id,'escalated',v.current_department,v.current_department,'Escalade automatique déclenchée par dépassement du SLA',
     jsonb_build_object('level',v_level,'automatic',true,'due_at',v.due_at));
   -- Department agents, assignee, department head and directorate head are notified by the workflow-event trigger.
   -- Platform administrators receive a separate escalation alert here, avoiding duplicate staff alerts.
   INSERT INTO public.platform_notifications(user_id,event_key,title,body,action_url)
   SELECT DISTINCT ur.user_id,
     'platform.workflow.escalation.'||v.id::text||'.level'||v_level,
     CASE WHEN v_level>=3 THEN 'Escalade hiérarchique urgente' ELSE 'Échéance opérationnelle dépassée' END,
     left(v.title||' · Niveau d’escalade '||v_level||'/5',400),
     '/admin?section=operations-center'
   FROM public.user_roles ur
   LEFT JOIN public.platform_notification_preferences pref ON pref.user_id=ur.user_id
   WHERE ur.role::text='admin' AND coalesce(pref.in_app_enabled,true);
   v_count:=v_count+1;
 END LOOP;
 RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_platform_support() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.claim_platform_support() TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.platform_workflow_can_access(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_workflow_can_access(text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.platform_assign_work_item(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_assign_work_item(uuid,uuid,text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.platform_update_work_item(uuid,text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_update_work_item(uuid,text,text,boolean) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.platform_approve_work_item(uuid,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_approve_work_item(uuid,boolean,text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.platform_request_work_transfer(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_request_work_transfer(uuid,text,text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.platform_respond_work_transfer(uuid,boolean,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_respond_work_transfer(uuid,boolean,uuid,text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.platform_create_department_case(text,text,text,text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_create_department_case(text,text,text,text,text,boolean) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.platform_add_work_item_note(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_add_work_item_note(uuid,text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.admin_set_platform_department_head(text,uuid,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_set_platform_department_head(text,uuid,integer) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.admin_set_platform_directorate_head(text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_set_platform_directorate_head(text,uuid) TO authenticated,service_role;

-- Automatic SLA deadlines, five-minute escalations, department notifications and multi-department staff profile.
CREATE OR REPLACE FUNCTION public.platform_create_work_item(p_title text,p_description text,p_department text,p_priority text DEFAULT 'normal',p_assignee uuid DEFAULT NULL,p_due_at timestamptz DEFAULT NULL,p_approval_required boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE v_id uuid; v_sla integer;
BEGIN
 IF auth.uid() IS NULL OR NOT public.platform_workflow_can_access(p_department) THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 IF p_priority NOT IN ('low','normal','high','critical') THEN RAISE EXCEPTION 'invalid_priority' USING errcode='22023'; END IF;
 IF p_assignee IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.platform_staff s WHERE s.user_id=p_assignee AND s.active AND p_department=ANY(s.departments)) THEN RAISE EXCEPTION 'assignee_not_authorized' USING errcode='42501'; END IF;
 SELECT sla_hours INTO v_sla FROM public.platform_departments WHERE code=p_department AND active;
 IF v_sla IS NULL THEN RAISE EXCEPTION 'department_not_found' USING errcode='P0002'; END IF;
 INSERT INTO public.platform_work_items(title,description,current_department,priority,assigned_to,created_by,due_at,approval_required,status)
 VALUES(left(trim(p_title),180),left(coalesce(p_description,''),10000),p_department,p_priority,p_assignee,auth.uid(),coalesce(p_due_at,now()+make_interval(hours=>v_sla)),p_approval_required,CASE WHEN p_assignee IS NULL THEN 'open' ELSE 'in_progress' END) RETURNING id INTO v_id;
 INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,to_department,to_assignee,note) VALUES(v_id,auth.uid(),'created',p_department,p_assignee,'Dossier créé');
 RETURN v_id;
END; $$;
REVOKE ALL ON FUNCTION public.platform_create_work_item(text,text,text,text,uuid,timestamptz,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_create_work_item(text,text,text,text,uuid,timestamptz,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_request_work_transfer(p_work_item uuid,p_target_department text,p_note text DEFAULT '')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE v public.platform_work_items%rowtype; v_head uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode='42501'; END IF;
 SELECT * INTO v FROM public.platform_work_items WHERE id=p_work_item FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'work_item_not_found' USING errcode='P0002'; END IF;
 SELECT head_user_id INTO v_head FROM public.platform_departments WHERE code=v.current_department;
 IF NOT (public.has_role(auth.uid(),'admin') OR v_head=auth.uid() OR v.assigned_to=auth.uid()) THEN RAISE EXCEPTION 'assigned_agent_or_department_head_required' USING errcode='42501'; END IF;
 IF p_target_department=v.current_department OR NOT EXISTS(SELECT 1 FROM public.platform_departments WHERE code=p_target_department AND active) THEN RAISE EXCEPTION 'invalid_target_department' USING errcode='22023'; END IF;
 UPDATE public.platform_work_items SET target_department=p_target_department,status='transfer_pending',updated_at=now() WHERE id=p_work_item;
 INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,from_assignee,note) VALUES(p_work_item,auth.uid(),'transfer_requested',v.current_department,p_target_department,v.assigned_to,left(coalesce(p_note,''),2000));
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.platform_request_work_transfer(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_request_work_transfer(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.my_platform_staff_profile()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT jsonb_build_object('department',s.department,'departments',s.departments,'permissions',s.permissions,'active',s.active)
 FROM public.platform_staff s WHERE s.user_id=auth.uid() AND s.active=true;
$$;
REVOKE ALL ON FUNCTION public.my_platform_staff_profile() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.my_platform_staff_profile() TO authenticated;

CREATE OR REPLACE FUNCTION public.dispatch_platform_workflow_escalations()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE v record; v_level integer; v_recipient uuid; v_count integer:=0;
BEGIN
 FOR v IN SELECT w.id,w.title,w.current_department,w.assigned_to,w.due_at,w.escalation_level,d.sla_hours,d.head_user_id
  FROM public.platform_work_items w JOIN public.platform_departments d ON d.code=w.current_department
  WHERE w.status IN ('open','in_progress','awaiting_approval') AND w.due_at IS NOT NULL AND w.due_at<now() AND w.escalation_level<5
  ORDER BY w.due_at LIMIT 250 FOR UPDATE OF w SKIP LOCKED
 LOOP
  v_level:=least(5,1+floor(extract(epoch from (now()-v.due_at))/(greatest(v.sla_hours,1)*3600))::integer);
  IF v_level<=v.escalation_level THEN CONTINUE; END IF;
  UPDATE public.platform_work_items SET escalation_level=v_level,updated_at=now() WHERE id=v.id;
  INSERT INTO public.platform_workflow_events(work_item_id,event_type,from_department,to_department,note,metadata)
  VALUES(v.id,'escalated',v.current_department,v.current_department,'Escalade automatique déclenchée par dépassement du SLA',jsonb_build_object('level',v_level,'automatic',true,'due_at',v.due_at));
  FOR v_recipient IN
   SELECT DISTINCT r.user_id FROM (
    SELECT v.assigned_to AS user_id WHERE v.assigned_to IS NOT NULL
    UNION SELECT v.head_user_id WHERE v.head_user_id IS NOT NULL
    UNION SELECT ur.user_id FROM public.user_roles ur WHERE ur.role::text='admin'
    UNION SELECT s.user_id FROM public.platform_staff s WHERE v_level=1 AND s.active AND v.current_department=ANY(s.departments)
   ) r LEFT JOIN public.platform_notification_preferences pref ON pref.user_id=r.user_id
   WHERE r.user_id IS NOT NULL AND coalesce(pref.in_app_enabled,true)
  LOOP
   INSERT INTO public.platform_notifications(user_id,event_key,title,body,action_url)
   VALUES(v_recipient,'platform.workflow.escalation.'||v.id::text||'.level'||v_level,
    CASE WHEN v_level>=3 THEN 'Escalade hiérarchique urgente' ELSE 'Échéance opérationnelle dépassée' END,
    left(v.title||' · Niveau d’escalade '||v_level||'/5',400),
    CASE WHEN EXISTS(SELECT 1 FROM public.user_roles ur WHERE ur.user_id=v_recipient AND ur.role::text='admin') THEN '/admin?section=operations-center' ELSE '/staff' END);
  END LOOP;
  v_count:=v_count+1;
 END LOOP;
 RETURN v_count;
END; $$;
REVOKE ALL ON FUNCTION public.dispatch_platform_workflow_escalations() FROM PUBLIC,anon,authenticated;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM cron.job WHERE jobname='eloogo-platform-workflow-escalations') THEN PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname='eloogo-platform-workflow-escalations'; END IF;
 PERFORM cron.schedule('eloogo-platform-workflow-escalations','*/5 * * * *','select public.dispatch_platform_workflow_escalations();');
END $$;
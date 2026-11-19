-- Harden ElooGo inter-department workflow actions before onboarding department agents.
CREATE OR REPLACE FUNCTION public.platform_respond_work_transfer(
  p_work_item uuid,
  p_accept boolean,
  p_assignee uuid DEFAULT NULL,
  p_note text DEFAULT ''
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $$
DECLARE v public.platform_work_items%rowtype;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING errcode='42501';
  END IF;
  SELECT * INTO v FROM public.platform_work_items WHERE id=p_work_item FOR UPDATE;
  IF NOT FOUND OR v.status<>'transfer_pending' OR v.target_department IS NULL THEN
    RAISE EXCEPTION 'transfer_not_pending' USING errcode='22023';
  END IF;
  IF NOT public.platform_workflow_can_access(v.target_department) THEN
    RAISE EXCEPTION 'forbidden' USING errcode='42501';
  END IF;
  IF p_accept AND NOT public.has_role(auth.uid(),'admin') AND p_assignee IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'self_assignment_only' USING errcode='42501';
  END IF;
  IF NOT p_accept AND p_assignee IS NOT NULL THEN
    RAISE EXCEPTION 'invalid_transfer_response' USING errcode='22023';
  END IF;
  IF p_assignee IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.platform_staff s
    WHERE s.user_id=p_assignee AND s.active AND v.target_department=ANY(s.departments)
  ) THEN
    RAISE EXCEPTION 'assignee_not_authorized' USING errcode='42501';
  END IF;
  IF p_accept THEN
    UPDATE public.platform_work_items
      SET current_department=v.target_department,target_department=NULL,assigned_to=p_assignee,
          status=CASE WHEN p_assignee IS NULL THEN 'open' ELSE 'in_progress' END,
          approved_by=NULL,resolved_at=NULL,updated_at=now()
      WHERE id=p_work_item;
    INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,from_assignee,to_assignee,note)
      VALUES(p_work_item,auth.uid(),'transfer_accepted',v.current_department,v.target_department,v.assigned_to,p_assignee,left(coalesce(p_note,''),2000));
  ELSE
    UPDATE public.platform_work_items
      SET target_department=NULL,status='open',assigned_to=NULL,updated_at=now()
      WHERE id=p_work_item;
    INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,from_assignee,note)
      VALUES(p_work_item,auth.uid(),'transfer_rejected',v.current_department,v.target_department,v.assigned_to,left(coalesce(p_note,''),2000));
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_respond_work_transfer(uuid,boolean,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_respond_work_transfer(uuid,boolean,uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_update_work_item(
  p_work_item uuid,
  p_status text,
  p_note text DEFAULT '',
  p_escalate boolean DEFAULT false
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $$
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
  IF v_status NOT IN ('open','in_progress','resolved','closed') THEN
    RAISE EXCEPTION 'invalid_status' USING errcode='22023';
  END IF;
  IF v_status IN ('resolved','closed') AND v.approval_required AND v.approved_by IS NULL THEN
    UPDATE public.platform_work_items
      SET status='awaiting_approval',resolution_note=left(coalesce(p_note,''),2000),resolved_at=NULL,updated_at=now()
      WHERE id=p_work_item;
    INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,note)
      VALUES(p_work_item,auth.uid(),'status_changed',v.current_department,v.current_department,'Résolution soumise à validation hiérarchique');
  ELSE
    UPDATE public.platform_work_items
      SET status=v_status,
          approved_by=CASE WHEN v_status IN ('open','in_progress') THEN NULL ELSE approved_by END,
          resolution_note=CASE WHEN coalesce(p_note,'')<>'' THEN left(p_note,2000) ELSE resolution_note END,
          updated_at=now(),
          resolved_at=CASE WHEN v_status IN ('resolved','closed') THEN now() ELSE NULL END
      WHERE id=p_work_item;
    INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,note)
      VALUES(p_work_item,auth.uid(),'status_changed',v.current_department,v.current_department,left(coalesce(p_note,''),2000));
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_update_work_item(uuid,text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_update_work_item(uuid,text,text,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_create_work_item(
  p_title text,p_description text,p_department text,p_priority text DEFAULT 'normal',
  p_assignee uuid DEFAULT NULL,p_due_at timestamptz DEFAULT NULL,p_approval_required boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $$
DECLARE v_id uuid; v_sla integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.platform_workflow_can_access(p_department) THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
  IF char_length(trim(coalesce(p_title,''))) NOT BETWEEN 3 AND 180 THEN RAISE EXCEPTION 'invalid_title' USING errcode='22023'; END IF;
  IF p_priority NOT IN ('low','normal','high','critical') THEN RAISE EXCEPTION 'invalid_priority' USING errcode='22023'; END IF;
  SELECT sla_hours INTO v_sla FROM public.platform_departments WHERE code=p_department AND active;
  IF v_sla IS NULL THEN RAISE EXCEPTION 'department_not_found' USING errcode='P0002'; END IF;
  IF p_assignee IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.platform_staff s WHERE s.user_id=p_assignee AND s.active AND p_department=ANY(s.departments)
  ) THEN RAISE EXCEPTION 'assignee_not_authorized' USING errcode='42501'; END IF;
  INSERT INTO public.platform_work_items(title,description,current_department,priority,assigned_to,created_by,due_at,approval_required,status)
  VALUES(left(trim(p_title),180),left(coalesce(p_description,''),10000),p_department,p_priority,p_assignee,auth.uid(),
         coalesce(p_due_at,now()+make_interval(hours=>v_sla)),coalesce(p_approval_required,false),
         CASE WHEN p_assignee IS NULL THEN 'open' ELSE 'in_progress' END)
  RETURNING id INTO v_id;
  INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,to_department,to_assignee,note)
  VALUES(v_id,auth.uid(),'created',p_department,p_assignee,'Dossier créé');
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_create_work_item(text,text,text,text,uuid,timestamptz,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_create_work_item(text,text,text,text,uuid,timestamptz,boolean) TO authenticated;

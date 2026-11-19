-- Enforce separation of duties for workflow approvals.
CREATE OR REPLACE FUNCTION public.platform_approve_work_item(
  p_work_item uuid,
  p_approve boolean,
  p_note text DEFAULT ''
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $$
DECLARE v public.platform_work_items%rowtype; v_head uuid; v_is_admin boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode='42501'; END IF;
  IF p_approve IS NULL THEN RAISE EXCEPTION 'invalid_approval_decision' USING errcode='22023'; END IF;
  SELECT * INTO v FROM public.platform_work_items WHERE id=p_work_item FOR UPDATE;
  IF NOT FOUND OR v.status<>'awaiting_approval' OR NOT v.approval_required THEN
    RAISE EXCEPTION 'approval_not_pending' USING errcode='22023';
  END IF;
  SELECT head_user_id INTO v_head FROM public.platform_departments WHERE code=v.current_department;
  v_is_admin:=public.has_role(auth.uid(),'admin');
  IF NOT (v_is_admin OR v_head=auth.uid()) THEN
    RAISE EXCEPTION 'department_head_or_admin_required' USING errcode='42501';
  END IF;
  IF NOT v_is_admin AND (auth.uid()=v.created_by OR auth.uid()=v.assigned_to) THEN
    RAISE EXCEPTION 'self_approval_not_allowed' USING errcode='42501';
  END IF;
  IF NOT p_approve AND char_length(trim(coalesce(p_note,'')))<3 THEN
    RAISE EXCEPTION 'rejection_reason_required' USING errcode='22023';
  END IF;
  UPDATE public.platform_work_items
    SET status=CASE WHEN p_approve THEN 'resolved' ELSE 'in_progress' END,
        approved_by=CASE WHEN p_approve THEN auth.uid() ELSE NULL END,
        resolved_at=CASE WHEN p_approve THEN now() ELSE NULL END,
        updated_at=now()
    WHERE id=p_work_item;
  INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,note)
    VALUES(p_work_item,auth.uid(),CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
           v.current_department,v.current_department,left(coalesce(p_note,''),2000));
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_approve_work_item(uuid,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_approve_work_item(uuid,boolean,text) TO authenticated;

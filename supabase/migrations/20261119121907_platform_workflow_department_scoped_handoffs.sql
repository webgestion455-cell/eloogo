-- Permit any authenticated collaborator scoped to the source department to request a handoff.
CREATE OR REPLACE FUNCTION public.platform_request_work_transfer(p_work_item uuid,p_target_department text,p_note text DEFAULT '')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE v public.platform_work_items%rowtype;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode='42501'; END IF;
 SELECT * INTO v FROM public.platform_work_items WHERE id=p_work_item FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'work_item_not_found' USING errcode='P0002'; END IF;
 IF NOT public.has_role(auth.uid(),'admin') AND NOT public.platform_workflow_can_access(v.current_department) THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 IF p_target_department=v.current_department OR NOT EXISTS(SELECT 1 FROM public.platform_departments WHERE code=p_target_department AND active) THEN RAISE EXCEPTION 'invalid_target_department' USING errcode='22023'; END IF;
 UPDATE public.platform_work_items SET target_department=p_target_department,status='transfer_pending',updated_at=now() WHERE id=p_work_item;
 INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,from_assignee,note)
 VALUES(p_work_item,auth.uid(),'transfer_requested',v.current_department,p_target_department,v.assigned_to,left(coalesce(p_note,''),2000));
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.platform_request_work_transfer(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_request_work_transfer(uuid,text,text) TO authenticated;
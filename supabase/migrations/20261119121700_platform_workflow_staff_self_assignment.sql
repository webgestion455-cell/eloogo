-- Secure self-assignment for authenticated department collaborators.
CREATE OR REPLACE FUNCTION public.platform_assign_work_item(p_work_item uuid,p_assignee uuid,p_note text DEFAULT '')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE v public.platform_work_items%rowtype;
BEGIN
 IF auth.uid() IS NULL OR p_assignee IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode='42501'; END IF;
 SELECT * INTO v FROM public.platform_work_items WHERE id=p_work_item FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'work_item_not_found' USING errcode='P0002'; END IF;
 IF NOT public.platform_workflow_can_access(v.current_department) THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 IF p_assignee<>auth.uid() AND NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'self_assignment_only' USING errcode='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.platform_staff s WHERE s.user_id=p_assignee AND s.active AND v.current_department=ANY(s.departments)) THEN RAISE EXCEPTION 'assignee_not_authorized' USING errcode='42501'; END IF;
 UPDATE public.platform_work_items SET assigned_to=p_assignee,status='in_progress',updated_at=now() WHERE id=p_work_item;
 INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,from_assignee,to_assignee,note)
 VALUES(p_work_item,auth.uid(),'assigned',v.current_department,v.current_department,v.assigned_to,p_assignee,left(coalesce(p_note,''),2000));
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.platform_assign_work_item(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_assign_work_item(uuid,uuid,text) TO authenticated;
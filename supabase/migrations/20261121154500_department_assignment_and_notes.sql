CREATE OR REPLACE FUNCTION public.platform_assign_work_item(p_work_item uuid,p_assignee uuid,p_note text DEFAULT '')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $$
DECLARE v public.platform_work_items%rowtype; v_head uuid; v_admin boolean;
BEGIN
 IF auth.uid() IS NULL OR p_assignee IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode='42501'; END IF;
 SELECT * INTO v FROM public.platform_work_items WHERE id=p_work_item FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'work_item_not_found' USING errcode='P0002'; END IF;
 IF NOT public.platform_workflow_can_access(v.current_department) THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 SELECT head_user_id INTO v_head FROM public.platform_departments WHERE code=v.current_department;
 v_admin:=public.has_role(auth.uid(),'admin');
 IF p_assignee<>auth.uid() AND NOT v_admin AND v_head IS DISTINCT FROM auth.uid() THEN
   RAISE EXCEPTION 'department_head_required_to_assign_colleague' USING errcode='42501';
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

CREATE OR REPLACE FUNCTION public.platform_list_department_staff(p_department text)
RETURNS TABLE(user_id uuid,display_name text,professional_title text)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.platform_workflow_can_access(p_department) THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 RETURN QUERY SELECT s.user_id,
   coalesce(nullif(btrim(s.display_name),''),nullif(btrim(p.full_name),''),split_part(coalesce(u.email,''),'@',1)),
   s.email_title
 FROM public.platform_staff s JOIN auth.users u ON u.id=s.user_id
 LEFT JOIN public.profiles p ON p.id=s.user_id
 WHERE s.active AND p_department=ANY(s.departments)
 ORDER BY coalesce(nullif(btrim(s.display_name),''),nullif(btrim(p.full_name),''),split_part(coalesce(u.email,''),'@',1));
END;
$$;

CREATE OR REPLACE FUNCTION public.platform_add_work_item_note(p_work_item uuid,p_note text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $$
DECLARE v public.platform_work_items%rowtype;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode='42501'; END IF;
 IF char_length(trim(coalesce(p_note,''))) NOT BETWEEN 2 AND 2000 THEN RAISE EXCEPTION 'invalid_note' USING errcode='22023'; END IF;
 SELECT * INTO v FROM public.platform_work_items WHERE id=p_work_item FOR UPDATE;
 IF NOT FOUND OR NOT public.platform_workflow_can_access(v.current_department) THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 INSERT INTO public.platform_workflow_events(work_item_id,actor_id,event_type,from_department,to_department,note)
 VALUES(p_work_item,auth.uid(),'note_added',v.current_department,v.current_department,left(trim(p_note),2000));
 UPDATE public.platform_work_items SET updated_at=now() WHERE id=p_work_item;
 RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.platform_list_department_staff(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_list_department_staff(text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.platform_add_work_item_note(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.platform_add_work_item_note(uuid,text) TO authenticated,service_role;

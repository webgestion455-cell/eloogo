CREATE OR REPLACE FUNCTION public.admin_update_platform_staff(
  p_user uuid,p_department text,p_permissions text[],p_active boolean DEFAULT true
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $$
DECLARE v_permissions text[]:=coalesce(p_permissions,'{}'::text[]);
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN
    RAISE EXCEPTION 'forbidden' USING errcode='42501';
  END IF;
  IF p_user IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_user) THEN
    RAISE EXCEPTION 'user_not_found' USING errcode='P0002';
  END IF;
  IF p_user=auth.uid() THEN RAISE EXCEPTION 'cannot_change_own_staff_access' USING errcode='22023'; END IF;
  IF p_department NOT IN ('support','recruitment','finance','operations','product') THEN
    RAISE EXCEPTION 'invalid_department' USING errcode='22023';
  END IF;
  IF NOT (v_permissions <@ ARRAY['support.manage','opportunities.manage','finance.view','operations.view','product.manage']::text[]) THEN
    RAISE EXCEPTION 'invalid_staff_permission' USING errcode='22023';
  END IF;
  IF p_department='product' AND 'support.manage'=ANY(v_permissions) THEN
    RAISE EXCEPTION 'product_cannot_receive_support_access' USING errcode='22023';
  END IF;
  INSERT INTO public.platform_staff(user_id,department,permissions,active,updated_at)
  VALUES(p_user,p_department,v_permissions,coalesce(p_active,true),now())
  ON CONFLICT(user_id) DO UPDATE SET department=excluded.department,permissions=excluded.permissions,
    active=excluded.active,updated_at=now();
  IF p_department='support' AND coalesce(p_active,true) THEN
    INSERT INTO public.user_roles(user_id,role) VALUES(p_user,'support') ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.user_roles WHERE user_id=p_user AND role::text='support';
  END IF;
  PERFORM public.platform_log('platform_staff.updated',
    jsonb_build_object('department',p_department,'active',coalesce(p_active,true),'permissions',v_permissions));
  RETURN true;
END;
$$;
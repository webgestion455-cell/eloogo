-- ElooGo organizational departments and accountable phishing-case assignment.
ALTER TABLE public.platform_staff DROP CONSTRAINT IF EXISTS platform_staff_department_check;
ALTER TABLE public.platform_staff DROP CONSTRAINT IF EXISTS platform_staff_departments_allowed;
ALTER TABLE public.platform_staff DROP CONSTRAINT IF EXISTS platform_staff_permissions_allowed;
ALTER TABLE public.platform_staff
  ADD CONSTRAINT platform_staff_department_check CHECK (department IN ('support','customer_success','security','compliance','technical','product','finance','operations','planning','communications','marketing','sales_partnerships','human_resources','recruitment')),
  ADD CONSTRAINT platform_staff_departments_allowed CHECK (departments <@ ARRAY['support','customer_success','security','compliance','technical','product','finance','operations','planning','communications','marketing','sales_partnerships','human_resources','recruitment']::text[] AND cardinality(departments) BETWEEN 1 AND 14),
  ADD CONSTRAINT platform_staff_permissions_allowed CHECK (permissions <@ ARRAY['support.manage','customer_success.manage','security.manage','compliance.manage','technical.manage','product.manage','finance.view','operations.view','planning.manage','communications.manage','marketing.manage','sales_partnerships.manage','human_resources.manage','opportunities.manage']::text[]);

ALTER TABLE public.tenant_email_security_cases ADD COLUMN IF NOT EXISTS assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL, ADD COLUMN IF NOT EXISTS assigned_department text, ADD COLUMN IF NOT EXISTS assignment_updated_at timestamptz;
ALTER TABLE public.platform_security_events ADD COLUMN IF NOT EXISTS assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL, ADD COLUMN IF NOT EXISTS assigned_department text, ADD COLUMN IF NOT EXISTS assignment_updated_at timestamptz;

CREATE TABLE IF NOT EXISTS public.platform_security_assignment_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 case_type text NOT NULL CHECK (case_type IN ('tenant_case','platform_event')),
 case_id uuid NOT NULL, actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 previous_assignee uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 new_assignee uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 department text, note text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS platform_security_assignment_events_case_idx ON public.platform_security_assignment_events(case_type,case_id,created_at DESC);
ALTER TABLE public.platform_security_assignment_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_security_assignment_events FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.platform_security_assignment_events TO authenticated;
DROP POLICY IF EXISTS platform_security_assignment_events_staff_read ON public.platform_security_assignment_events;
CREATE POLICY platform_security_assignment_events_staff_read ON public.platform_security_assignment_events FOR SELECT TO authenticated USING (public.claim_platform_support());

CREATE OR REPLACE FUNCTION public.admin_update_platform_staff_multi(p_user uuid,p_departments text[],p_active boolean DEFAULT true)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE v_departments text[]; v_permissions text[];
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 IF p_user IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_user) THEN RAISE EXCEPTION 'user_not_found' USING errcode='P0002'; END IF;
 IF p_user=auth.uid() THEN RAISE EXCEPTION 'cannot_change_own_staff_access' USING errcode='22023'; END IF;
 SELECT coalesce(array_agg(DISTINCT d ORDER BY d),'{}'::text[]) INTO v_departments FROM unnest(coalesce(p_departments,'{}'::text[])) d;
 IF cardinality(v_departments)<1 OR NOT (v_departments <@ ARRAY['support','customer_success','security','compliance','technical','product','finance','operations','planning','communications','marketing','sales_partnerships','human_resources','recruitment']::text[]) THEN RAISE EXCEPTION 'invalid_department' USING errcode='22023'; END IF;
 SELECT coalesce(array_agg(DISTINCT perm ORDER BY perm),'{}'::text[]) INTO v_permissions
 FROM unnest(v_departments) d CROSS JOIN LATERAL unnest(CASE d
  WHEN 'support' THEN ARRAY['support.manage']::text[] WHEN 'customer_success' THEN ARRAY['customer_success.manage']::text[]
  WHEN 'security' THEN ARRAY['security.manage']::text[] WHEN 'compliance' THEN ARRAY['compliance.manage']::text[]
  WHEN 'technical' THEN ARRAY['technical.manage']::text[] WHEN 'product' THEN ARRAY['support.manage','product.manage']::text[]
  WHEN 'finance' THEN ARRAY['finance.view']::text[] WHEN 'operations' THEN ARRAY['operations.view']::text[]
  WHEN 'planning' THEN ARRAY['planning.manage']::text[] WHEN 'communications' THEN ARRAY['communications.manage']::text[]
  WHEN 'marketing' THEN ARRAY['marketing.manage']::text[] WHEN 'sales_partnerships' THEN ARRAY['sales_partnerships.manage']::text[]
  WHEN 'human_resources' THEN ARRAY['human_resources.manage']::text[] WHEN 'recruitment' THEN ARRAY['opportunities.manage']::text[] ELSE '{}'::text[] END) perm;
 INSERT INTO public.platform_staff(user_id,department,departments,permissions,active,updated_at)
 VALUES(p_user,v_departments[1],v_departments,v_permissions,coalesce(p_active,true),now())
 ON CONFLICT(user_id) DO UPDATE SET department=excluded.department,departments=excluded.departments,permissions=excluded.permissions,active=excluded.active,updated_at=now();
 IF ('support'=ANY(v_departments) OR 'product'=ANY(v_departments)) AND coalesce(p_active,true) THEN INSERT INTO public.user_roles(user_id,role) VALUES(p_user,'support') ON CONFLICT DO NOTHING;
 ELSE DELETE FROM public.user_roles WHERE user_id=p_user AND role::text='support'; END IF;
 PERFORM public.platform_log('platform_staff.updated',jsonb_build_object('departments',v_departments,'active',coalesce(p_active,true),'permissions',v_permissions));
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.admin_update_platform_staff_multi(uuid,text[],boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_update_platform_staff_multi(uuid,text[],boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.accept_platform_staff_invitation(p_token_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public','auth' AS $$
DECLARE v_inv public.platform_staff_invitations%rowtype; v_user uuid:=auth.uid(); v_email text; v_email_confirmed_at timestamptz; v_permissions text[];
BEGIN
 IF v_user IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode='42501'; END IF;
 SELECT email,email_confirmed_at INTO v_email,v_email_confirmed_at FROM auth.users WHERE id=v_user;
 IF v_email IS NULL THEN RAISE EXCEPTION 'user_not_found' USING errcode='P0002'; END IF;
 IF v_email_confirmed_at IS NULL THEN RAISE EXCEPTION 'email_not_verified' USING errcode='42501'; END IF;
 SELECT * INTO v_inv FROM public.platform_staff_invitations WHERE token_hash=p_token_hash FOR UPDATE;
 IF NOT FOUND OR v_inv.accepted_at IS NOT NULL OR v_inv.expires_at<=now() THEN RAISE EXCEPTION 'invalid_invitation' USING errcode='22023'; END IF;
 IF lower(trim(v_email))<>lower(trim(v_inv.email)) THEN RAISE EXCEPTION 'email_mismatch' USING errcode='42501'; END IF;
 IF cardinality(v_inv.departments)<1 OR NOT (v_inv.departments <@ ARRAY['support','customer_success','security','compliance','technical','product','finance','operations','planning','communications','marketing','sales_partnerships','human_resources','recruitment']::text[]) THEN RAISE EXCEPTION 'invalid_department' USING errcode='22023'; END IF;
 SELECT coalesce(array_agg(DISTINCT permission ORDER BY permission),'{}'::text[]) INTO v_permissions
 FROM unnest(v_inv.departments) department CROSS JOIN LATERAL unnest(CASE department
  WHEN 'support' THEN ARRAY['support.manage']::text[] WHEN 'customer_success' THEN ARRAY['customer_success.manage']::text[]
  WHEN 'security' THEN ARRAY['security.manage']::text[] WHEN 'compliance' THEN ARRAY['compliance.manage']::text[]
  WHEN 'technical' THEN ARRAY['technical.manage']::text[] WHEN 'product' THEN ARRAY['support.manage','product.manage']::text[]
  WHEN 'finance' THEN ARRAY['finance.view']::text[] WHEN 'operations' THEN ARRAY['operations.view']::text[]
  WHEN 'planning' THEN ARRAY['planning.manage']::text[] WHEN 'communications' THEN ARRAY['communications.manage']::text[]
  WHEN 'marketing' THEN ARRAY['marketing.manage']::text[] WHEN 'sales_partnerships' THEN ARRAY['sales_partnerships.manage']::text[]
  WHEN 'human_resources' THEN ARRAY['human_resources.manage']::text[] WHEN 'recruitment' THEN ARRAY['opportunities.manage']::text[] ELSE '{}'::text[] END) permission;
 INSERT INTO public.platform_staff(user_id,department,departments,permissions,active,display_name,email_title,updated_at)
 VALUES(v_user,v_inv.departments[1],v_inv.departments,v_permissions,true,v_inv.display_name,v_inv.email_title,now())
 ON CONFLICT(user_id) DO UPDATE SET department=excluded.department,departments=excluded.departments,permissions=excluded.permissions,active=true,display_name=excluded.display_name,email_title=excluded.email_title,updated_at=now();
 IF 'support'=ANY(v_inv.departments) OR 'product'=ANY(v_inv.departments) THEN INSERT INTO public.user_roles(user_id,role) VALUES(v_user,'support') ON CONFLICT DO NOTHING;
 ELSE DELETE FROM public.user_roles WHERE user_id=v_user AND role::text='support'; END IF;
 UPDATE public.platform_staff_invitations SET accepted_at=now() WHERE id=v_inv.id AND accepted_at IS NULL;
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.accept_platform_staff_invitation(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.accept_platform_staff_invitation(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_platform_security_agents()
RETURNS TABLE(user_id uuid,display_name text,email text,professional_title text,departments text[])
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR EXISTS(SELECT 1 FROM public.platform_staff s WHERE s.user_id=auth.uid() AND s.active=true AND ('security.manage'=ANY(s.permissions) OR 'compliance.manage'=ANY(s.permissions)))) THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 RETURN QUERY SELECT s.user_id,coalesce(nullif(s.display_name,''),u.email,'Agent ElooGo')::text,coalesce(u.email,'')::text,coalesce(nullif(s.email_title,''),'Agent sécurité ElooGo')::text,s.departments
 FROM public.platform_staff s JOIN auth.users u ON u.id=s.user_id WHERE s.active=true AND ('security.manage'=ANY(s.permissions) OR 'compliance.manage'=ANY(s.permissions)) ORDER BY s.display_name,u.email;
END; $$;
REVOKE ALL ON FUNCTION public.admin_list_platform_security_agents() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_list_platform_security_agents() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_assign_security_case(
 p_case_type text,p_case_id uuid,p_assignee uuid,p_department text DEFAULT 'security',p_note text DEFAULT ''
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,auth AS $$
DECLARE v_previous uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
 IF p_case_type NOT IN ('tenant_case','platform_event') THEN RAISE EXCEPTION 'invalid_case_type' USING errcode='22023'; END IF;
 IF p_assignee IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.platform_staff s WHERE s.user_id=p_assignee AND s.active=true AND ('security.manage'=ANY(s.permissions) OR 'compliance.manage'=ANY(s.permissions))) THEN RAISE EXCEPTION 'assignee_not_authorized' USING errcode='42501'; END IF;
 IF p_department NOT IN ('security','compliance') THEN RAISE EXCEPTION 'invalid_department' USING errcode='22023'; END IF;
 IF p_case_type='tenant_case' THEN
  SELECT assigned_to INTO v_previous FROM public.tenant_email_security_cases WHERE id=p_case_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'case_not_found' USING errcode='P0002'; END IF;
  UPDATE public.tenant_email_security_cases SET assigned_to=p_assignee,assigned_department=p_department,assignment_updated_at=now(),updated_at=now() WHERE id=p_case_id;
 ELSE
  SELECT assigned_to INTO v_previous FROM public.platform_security_events WHERE id=p_case_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'case_not_found' USING errcode='P0002'; END IF;
  UPDATE public.platform_security_events SET assigned_to=p_assignee,assigned_department=p_department,assignment_updated_at=now(),updated_at=now(),updated_by=auth.uid() WHERE id=p_case_id;
 END IF;
 INSERT INTO public.platform_security_assignment_events(case_type,case_id,actor_id,previous_assignee,new_assignee,department,note)
 VALUES(p_case_type,p_case_id,auth.uid(),v_previous,p_assignee,p_department,left(coalesce(p_note,''),1000));
 PERFORM public.platform_log('platform.security_case_assigned',jsonb_build_object('case_type',p_case_type,'case_id',p_case_id,'assigned',p_assignee IS NOT NULL,'department',p_department));
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.admin_assign_security_case(text,uuid,uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_assign_security_case(text,uuid,uuid,text,text) TO authenticated;
DROP POLICY IF EXISTS platform_security_assignment_events_staff_read ON public.platform_security_assignment_events;
CREATE POLICY platform_security_assignment_events_staff_read ON public.platform_security_assignment_events
 FOR SELECT TO authenticated USING (
  public.claim_platform_support()
  OR public.claim_platform_staff_permission('security.manage')
  OR public.claim_platform_staff_permission('compliance.manage')
 );

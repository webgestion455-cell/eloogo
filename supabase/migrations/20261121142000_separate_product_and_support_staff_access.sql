-- Keep Product staff separate from the Support inbox and permissions.
CREATE OR REPLACE FUNCTION public.admin_update_platform_staff_multi(p_user uuid,p_departments text[],p_active boolean DEFAULT true)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $$
DECLARE v_departments text[]; v_permissions text[];
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;
  IF p_user IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_user) THEN RAISE EXCEPTION 'user_not_found' USING errcode='P0002'; END IF;
  IF p_user=auth.uid() THEN RAISE EXCEPTION 'cannot_change_own_staff_access' USING errcode='22023'; END IF;
  SELECT coalesce(array_agg(DISTINCT d ORDER BY d),'{}'::text[]) INTO v_departments
  FROM unnest(coalesce(p_departments,'{}'::text[])) d;
  IF cardinality(v_departments)<1 OR NOT (v_departments <@ ARRAY[
    'support','customer_success','security','compliance','technical','product','finance',
    'operations','planning','communications','marketing','sales_partnerships','human_resources','recruitment'
  ]::text[]) THEN RAISE EXCEPTION 'invalid_department' USING errcode='22023'; END IF;
  SELECT coalesce(array_agg(DISTINCT perm ORDER BY perm),'{}'::text[]) INTO v_permissions
  FROM unnest(v_departments) d
  CROSS JOIN LATERAL unnest(CASE d
    WHEN 'support' THEN ARRAY['support.manage']::text[]
    WHEN 'customer_success' THEN ARRAY['customer_success.manage']::text[]
    WHEN 'security' THEN ARRAY['security.manage']::text[]
    WHEN 'compliance' THEN ARRAY['compliance.manage']::text[]
    WHEN 'technical' THEN ARRAY['technical.manage']::text[]
    WHEN 'product' THEN ARRAY['product.manage']::text[]
    WHEN 'finance' THEN ARRAY['finance.view']::text[]
    WHEN 'operations' THEN ARRAY['operations.view']::text[]
    WHEN 'planning' THEN ARRAY['planning.manage']::text[]
    WHEN 'communications' THEN ARRAY['communications.manage']::text[]
    WHEN 'marketing' THEN ARRAY['marketing.manage']::text[]
    WHEN 'sales_partnerships' THEN ARRAY['sales_partnerships.manage']::text[]
    WHEN 'human_resources' THEN ARRAY['human_resources.manage']::text[]
    WHEN 'recruitment' THEN ARRAY['opportunities.manage']::text[]
    ELSE '{}'::text[] END) perm;
  INSERT INTO public.platform_staff(user_id,department,departments,permissions,active,updated_at)
  VALUES(p_user,v_departments[1],v_departments,v_permissions,coalesce(p_active,true),now())
  ON CONFLICT(user_id) DO UPDATE SET department=excluded.department,departments=excluded.departments,
    permissions=excluded.permissions,active=excluded.active,updated_at=now();
  IF 'support'=ANY(v_departments) AND coalesce(p_active,true) THEN
    INSERT INTO public.user_roles(user_id,role) VALUES(p_user,'support') ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.user_roles WHERE user_id=p_user AND role::text='support';
  END IF;
  PERFORM public.platform_log('platform_staff.updated',jsonb_build_object('departments',v_departments,'active',coalesce(p_active,true),'permissions',v_permissions));
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_platform_staff_invitation(p_token_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $$
DECLARE v_inv public.platform_staff_invitations%rowtype; v_user uuid:=auth.uid(); v_email text;
  v_email_confirmed_at timestamptz; v_permissions text[];
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode='42501'; END IF;
  SELECT email,email_confirmed_at INTO v_email,v_email_confirmed_at FROM auth.users WHERE id=v_user;
  IF v_email IS NULL THEN RAISE EXCEPTION 'user_not_found' USING errcode='P0002'; END IF;
  IF v_email_confirmed_at IS NULL THEN RAISE EXCEPTION 'email_not_verified' USING errcode='42501'; END IF;
  SELECT * INTO v_inv FROM public.platform_staff_invitations WHERE token_hash=p_token_hash FOR UPDATE;
  IF NOT FOUND OR v_inv.accepted_at IS NOT NULL OR v_inv.expires_at<=now() THEN RAISE EXCEPTION 'invalid_invitation' USING errcode='22023'; END IF;
  IF lower(trim(v_email))<>lower(trim(v_inv.email)) THEN RAISE EXCEPTION 'email_mismatch' USING errcode='42501'; END IF;
  IF cardinality(v_inv.departments)<1 OR NOT (v_inv.departments <@ ARRAY[
    'support','customer_success','security','compliance','technical','product','finance',
    'operations','planning','communications','marketing','sales_partnerships','human_resources','recruitment'
  ]::text[]) THEN RAISE EXCEPTION 'invalid_department' USING errcode='22023'; END IF;
  SELECT coalesce(array_agg(DISTINCT permission ORDER BY permission),'{}'::text[]) INTO v_permissions
  FROM unnest(v_inv.departments) department
  CROSS JOIN LATERAL unnest(CASE department
    WHEN 'support' THEN ARRAY['support.manage']::text[]
    WHEN 'customer_success' THEN ARRAY['customer_success.manage']::text[]
    WHEN 'security' THEN ARRAY['security.manage']::text[]
    WHEN 'compliance' THEN ARRAY['compliance.manage']::text[]
    WHEN 'technical' THEN ARRAY['technical.manage']::text[]
    WHEN 'product' THEN ARRAY['product.manage']::text[]
    WHEN 'finance' THEN ARRAY['finance.view']::text[]
    WHEN 'operations' THEN ARRAY['operations.view']::text[]
    WHEN 'planning' THEN ARRAY['planning.manage']::text[]
    WHEN 'communications' THEN ARRAY['communications.manage']::text[]
    WHEN 'marketing' THEN ARRAY['marketing.manage']::text[]
    WHEN 'sales_partnerships' THEN ARRAY['sales_partnerships.manage']::text[]
    WHEN 'human_resources' THEN ARRAY['human_resources.manage']::text[]
    WHEN 'recruitment' THEN ARRAY['opportunities.manage']::text[]
    ELSE '{}'::text[] END) permission;
  INSERT INTO public.platform_staff(user_id,department,departments,permissions,active,display_name,email_title,updated_at)
  VALUES(v_user,v_inv.departments[1],v_inv.departments,v_permissions,true,v_inv.display_name,v_inv.email_title,now())
  ON CONFLICT(user_id) DO UPDATE SET department=excluded.department,departments=excluded.departments,
    permissions=excluded.permissions,active=true,display_name=excluded.display_name,email_title=excluded.email_title,updated_at=now();
  IF 'support'=ANY(v_inv.departments) THEN
    INSERT INTO public.user_roles(user_id,role) VALUES(v_user,'support') ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.user_roles WHERE user_id=v_user AND role::text='support';
  END IF;
  UPDATE public.platform_staff_invitations SET accepted_at=now() WHERE id=v_inv.id AND accepted_at IS NULL;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_platform_staff_inbox_reply(p_event_key text,p_title text,p_body text,p_action_url text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public'
AS $$
DECLARE v_conversation_id text; v_department text:='support'; v_recipient record; v_recipient_action_url text;
BEGIN
  v_conversation_id:=substring(coalesce(p_action_url,'') from '[?&]emailConversation=([0-9a-f-]{36})');
  IF v_conversation_id IS NULL THEN v_conversation_id:=substring(coalesce(p_action_url,'') from '[?&]conversation=([0-9a-f-]{36})'); END IF;
  IF v_conversation_id IS NOT NULL AND p_event_key='platform.email.reply' THEN
    SELECT department INTO v_department FROM public.platform_customer_email_conversations WHERE id=v_conversation_id::uuid;
  END IF;
  FOR v_recipient IN
    SELECT candidates.user_id,bool_or(candidates.is_admin) AS is_admin
    FROM (
      SELECT ur.user_id,true AS is_admin FROM public.user_roles ur
      WHERE ur.role::text='admin'
      UNION ALL
      SELECT ps.user_id,false AS is_admin FROM public.platform_staff ps
      WHERE ps.active=true AND coalesce(v_department,'support')<>'security'
        AND ('support.manage'=ANY(coalesce(ps.permissions,'{}'::text[]))
          OR ps.department='support' OR 'support'=ANY(coalesce(ps.departments,'{}'::text[])))
    ) candidates
    LEFT JOIN public.platform_notification_preferences pref ON pref.user_id=candidates.user_id
    WHERE coalesce(pref.in_app_enabled,true)
    GROUP BY candidates.user_id
  LOOP
    v_recipient_action_url:=p_action_url;
    IF p_event_key='platform.email.reply' AND v_conversation_id IS NOT NULL THEN
      IF v_recipient.is_admin THEN v_recipient_action_url:='/admin?section=outreach&conversation='||v_conversation_id;
      ELSE v_recipient_action_url:='/support?section=emails&emailConversation='||v_conversation_id; END IF;
    END IF;
    INSERT INTO public.platform_notifications(user_id,event_key,title,body,action_url)
    VALUES(v_recipient.user_id,left(p_event_key,120),left(p_title,140),left(p_body,400),v_recipient_action_url);
  END LOOP;
END;
$$;

-- Repair any historical Product-only accounts without changing users assigned to Support as well.
UPDATE public.platform_staff
SET permissions=array_remove(permissions,'support.manage'),updated_at=now()
WHERE 'product'=ANY(departments) AND NOT ('support'=ANY(departments));
DELETE FROM public.user_roles ur
USING public.platform_staff ps
WHERE ur.user_id=ps.user_id AND ur.role::text='support'
  AND 'product'=ANY(ps.departments) AND NOT ('support'=ANY(ps.departments));

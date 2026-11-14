-- Extend MFA enforcement to less-visible SECURITY DEFINER RPCs and destructive actions.
CREATE OR REPLACE FUNCTION public.is_tenant_member(_tenant uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.tenant_members m
    JOIN public.tenants t ON t.id=m.tenant_id
    WHERE m.tenant_id=_tenant AND m.user_id=auth.uid() AND t.status='active'
      AND (
        NOT (
          m.role IN ('owner','admin')
          OR EXISTS (
            SELECT 1 FROM public.role_permissions rp
            WHERE rp.sector=t.sector AND rp.role=m.role
              AND rp.permission IN ('settings.manage','team.manage','school.manage')
          )
        )
        OR EXISTS (
          SELECT 1 FROM public.tenant_admin_mfa_sessions s
          WHERE s.tenant_id=m.tenant_id AND s.user_id=m.user_id
            AND s.session_id::text=COALESCE(auth.jwt()->>'session_id','')
            AND s.expires_at>now()
        )
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.my_permissions(_tenant uuid)
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT CASE
    WHEN (
      m.role IN ('owner','admin')
      OR EXISTS (
        SELECT 1 FROM public.role_permissions elevated
        WHERE elevated.sector=t.sector AND elevated.role=m.role
          AND elevated.permission IN ('settings.manage','team.manage','school.manage')
      )
    ) AND NOT EXISTS (
      SELECT 1 FROM public.tenant_admin_mfa_sessions s
      WHERE s.tenant_id=m.tenant_id AND s.user_id=m.user_id
        AND s.session_id::text=COALESCE(auth.jwt()->>'session_id','')
        AND s.expires_at>now()
    ) THEN '{}'::text[]
    WHEN m.role='owner' THEN ARRAY['*']::text[]
    ELSE COALESCE((
      SELECT array_agg(rp.permission) FROM public.role_permissions rp
      WHERE rp.sector=t.sector AND rp.role=m.role
    ),'{}'::text[])
  END
  FROM public.tenant_members m JOIN public.tenants t ON t.id=m.tenant_id
  WHERE m.tenant_id=_tenant AND m.user_id=auth.uid() AND t.status='active';
$function$;

CREATE OR REPLACE FUNCTION public.get_tenant_unread_message_counts(p_tenant_id uuid)
RETURNS TABLE(conversation_id uuid, unread_count bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT m.conversation_id, count(*)::bigint AS unread_count
  FROM public.tenant_messages m
  JOIN public.tenant_conversations c ON c.id=m.conversation_id AND c.tenant_id=m.tenant_id
  JOIN public.tenants t ON t.id=m.tenant_id
  WHERE m.tenant_id=p_tenant_id
    AND auth.uid() IS NOT NULL
    AND public.is_tenant_member(p_tenant_id)
    AND m.deleted_at IS NULL
    AND (
      (
        c.type='customer_chat'
        AND EXISTS (
          SELECT 1 FROM public.tenant_members tm
          WHERE tm.tenant_id=p_tenant_id AND tm.user_id=auth.uid()
            AND (
              tm.role IN ('owner','admin','manager','director')
              OR EXISTS (
                SELECT 1 FROM public.role_permissions rp
                WHERE rp.sector=t.sector AND rp.role=tm.role AND rp.permission='messages.manage'
              )
            )
        )
      )
      OR (
        c.type IN ('internal_direct','internal_group')
        AND EXISTS (
          SELECT 1 FROM public.tenant_conversation_participants p
          WHERE p.conversation_id=c.id AND p.tenant_id=p_tenant_id
            AND p.user_id=auth.uid() AND p.left_at IS NULL
        )
      )
    )
    AND (
      (c.type='customer_chat' AND m.sender_type='visitor')
      OR (c.type IN ('internal_direct','internal_group') AND m.sender_type='member' AND m.sender_id IS DISTINCT FROM auth.uid())
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.tenant_message_reads r
      WHERE r.message_id=m.id AND r.tenant_id=m.tenant_id AND r.user_id=auth.uid()
    )
  GROUP BY m.conversation_id;
$function$;

CREATE OR REPLACE FUNCTION public.get_eloogo_support_message_profiles(p_conversation_id uuid)
RETURNS TABLE(user_id uuid, display_name text, avatar_url text, role text)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.eloogo_support_conversations c
    WHERE c.id=p_conversation_id
      AND (
        (EXISTS (SELECT 1 FROM public.tenant_members m WHERE m.tenant_id=c.tenant_id AND m.user_id=auth.uid())
          AND public.is_tenant_member(c.tenant_id))
        OR EXISTS (
          SELECT 1 FROM public.user_roles r
          WHERE r.user_id=auth.uid() AND r.role::text='support'
            AND NOT EXISTS (SELECT 1 FROM public.user_roles a WHERE a.user_id=auth.uid() AND a.role::text='admin')
        )
        OR public.has_role(auth.uid(),'admin'::public.app_role)
      )
  ) THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;

  RETURN QUERY
  SELECT DISTINCT u.id,
    COALESCE(NULLIF(btrim(u.raw_user_meta_data->>'full_name'),''),NULLIF(btrim(u.raw_user_meta_data->>'name'),''),NULLIF(split_part(COALESCE(u.email,''),'@',1),''),'Équipe support ElooGo')::text,
    COALESCE(NULLIF(btrim(u.raw_user_meta_data->>'avatar_url'),''),NULLIF(btrim(u.raw_user_meta_data->>'picture'),''))::text,
    r.role::text
  FROM public.eloogo_support_messages msg
  JOIN auth.users u ON u.id=msg.sender_id
  LEFT JOIN public.user_roles r ON r.user_id=u.id AND r.role::text IN ('admin','support')
  WHERE msg.conversation_id=p_conversation_id AND msg.sender_type='eloogo';
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_platform_support_agents()
RETURNS TABLE(user_id uuid, display_name text, email text, role text, professional_title text, avatar_url text)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT (
    public.has_role(auth.uid(),'admin'::public.app_role)
    OR (
      EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role::text='support')
      AND NOT EXISTS (SELECT 1 FROM public.user_roles a WHERE a.user_id=auth.uid() AND a.role::text='admin')
    )
  ) THEN RAISE EXCEPTION 'forbidden' USING errcode='42501'; END IF;

  RETURN QUERY
  SELECT u.id,
    COALESCE(NULLIF(btrim(u.raw_user_meta_data->>'full_name'),''),NULLIF(btrim(u.raw_user_meta_data->>'name'),''),NULLIF(split_part(COALESCE(u.email,''),'@',1),''),'Agent ElooGo')::text,
    COALESCE(u.email,'')::text,
    r.role::text,
    COALESCE((SELECT NULLIF(btrim(email_default_title),'') FROM public.platform_settings WHERE id=1),'Équipe ElooGo')::text,
    COALESCE(NULLIF(btrim(u.raw_user_meta_data->>'avatar_url'),''),NULLIF(btrim(u.raw_user_meta_data->>'picture'),''))::text
  FROM auth.users u JOIN public.user_roles r ON r.user_id=u.id
  WHERE r.role::text IN ('admin','support')
  ORDER BY CASE r.role::text WHEN 'support' THEN 0 ELSE 1 END,
    COALESCE(NULLIF(btrim(u.raw_user_meta_data->>'full_name'),''),u.email,u.id::text);
END;
$function$;

CREATE OR REPLACE FUNCTION public.request_tenant_deletion(p_tenant uuid,p_confirmation text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth','sentinel_private'
AS $function$
DECLARE v_user uuid:=auth.uid(); v_tenant public.tenants%rowtype; v_due timestamptz;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode='42501'; END IF;
  SELECT * INTO v_tenant FROM public.tenants WHERE id=p_tenant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'tenant_not_found' USING errcode='P0002'; END IF;
  IF p_confirmation IS DISTINCT FROM v_tenant.slug THEN RAISE EXCEPTION 'confirmation_mismatch' USING errcode='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenant_members tm WHERE tm.tenant_id=p_tenant AND tm.user_id=v_user AND tm.role='owner') THEN
    RAISE EXCEPTION 'tenant_owner_required' USING errcode='42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.tenant_admin_mfa_sessions s
    WHERE s.tenant_id=p_tenant AND s.user_id=v_user
      AND s.session_id::text=COALESCE(auth.jwt()->>'session_id','') AND s.expires_at>now()
  ) THEN RAISE EXCEPTION 'mfa_required' USING errcode='42501'; END IF;
  IF EXISTS (SELECT 1 FROM public.tenant_members other WHERE other.tenant_id=p_tenant AND other.role='owner' AND other.user_id<>v_user) THEN
    RAISE EXCEPTION 'transfer_shared_workspace_ownership_first' USING errcode='22023';
  END IF;
  IF v_tenant.status='deletion_pending' THEN RAISE EXCEPTION 'deletion_already_pending' USING errcode='22023'; END IF;
  INSERT INTO sentinel_private.tenant_deletion_requests(tenant_id,requested_by,previous_status,previous_suspended_reason,request_source)
  VALUES(p_tenant,v_user,v_tenant.status,v_tenant.suspended_reason,'workspace') RETURNING scheduled_for INTO v_due;
  UPDATE public.tenants SET status='deletion_pending',suspended_reason='Suppression demandée par le propriétaire. Période de récupération de 30 jours.' WHERE id=p_tenant;
  RETURN v_due;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_tenant_deletion(p_tenant uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'pg_catalog','public','auth','sentinel_private'
AS $function$
DECLARE v_user uuid:=auth.uid(); v_req sentinel_private.tenant_deletion_requests%rowtype;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode='42501'; END IF;
  SELECT * INTO v_req FROM sentinel_private.tenant_deletion_requests
  WHERE tenant_id=p_tenant AND status='requested' AND account_request_id IS NULL FOR UPDATE;
  IF NOT FOUND OR v_req.requested_by IS DISTINCT FROM v_user THEN
    RAISE EXCEPTION 'deletion_request_not_found' USING errcode='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenant_members tm WHERE tm.tenant_id=p_tenant AND tm.user_id=v_user AND tm.role='owner') THEN
    RAISE EXCEPTION 'tenant_owner_required' USING errcode='42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.tenant_admin_mfa_sessions s
    WHERE s.tenant_id=p_tenant AND s.user_id=v_user
      AND s.session_id::text=COALESCE(auth.jwt()->>'session_id','') AND s.expires_at>now()
  ) THEN RAISE EXCEPTION 'mfa_required' USING errcode='42501'; END IF;
  UPDATE public.tenants SET status=v_req.previous_status,suspended_reason=v_req.previous_suspended_reason
  WHERE id=p_tenant AND status='deletion_pending';
  UPDATE sentinel_private.tenant_deletion_requests SET status='cancelled',cancelled_at=now() WHERE id=v_req.id;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.is_active_conversation_participant(
  p_conversation_id uuid,p_tenant_id uuid,p_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.tenant_conversation_participants p
    WHERE p.conversation_id=p_conversation_id AND p.tenant_id=p_tenant_id
      AND p.user_id=p_user_id AND p.left_at IS NULL
      AND (p_user_id=auth.uid() OR auth.role()='service_role')
  );
$function$;

CREATE OR REPLACE FUNCTION public.accept_platform_staff_invitation(p_token_hash text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
DECLARE
  v_inv public.platform_staff_invitations%rowtype;
  v_user uuid := auth.uid();
  v_email text;
  v_email_confirmed_at timestamptz;
  v_permissions text[];
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING errcode = '42501';
  END IF;

  SELECT email, email_confirmed_at
    INTO v_email, v_email_confirmed_at
  FROM auth.users
  WHERE id = v_user;

  IF v_email IS NULL THEN
    RAISE EXCEPTION 'user_not_found' USING errcode = 'P0002';
  END IF;
  IF v_email_confirmed_at IS NULL THEN
    RAISE EXCEPTION 'email_not_verified' USING errcode = '42501';
  END IF;

  SELECT *
    INTO v_inv
  FROM public.platform_staff_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND OR v_inv.accepted_at IS NOT NULL OR v_inv.expires_at <= now() THEN
    RAISE EXCEPTION 'invalid_invitation' USING errcode = '22023';
  END IF;
  IF lower(trim(v_email)) <> lower(trim(v_inv.email)) THEN
    RAISE EXCEPTION 'email_mismatch' USING errcode = '42501';
  END IF;
  IF cardinality(v_inv.departments) < 1
     OR NOT (v_inv.departments <@ ARRAY['support','recruitment','finance','operations','product']::text[]) THEN
    RAISE EXCEPTION 'invalid_department' USING errcode = '22023';
  END IF;

  SELECT coalesce(array_agg(DISTINCT permission ORDER BY permission), '{}'::text[])
    INTO v_permissions
  FROM unnest(v_inv.departments) AS department
  CROSS JOIN LATERAL unnest(
    CASE department
      WHEN 'support' THEN ARRAY['support.manage']::text[]
      WHEN 'product' THEN ARRAY['support.manage','product.manage']::text[]
      WHEN 'recruitment' THEN ARRAY['opportunities.manage']::text[]
      WHEN 'finance' THEN ARRAY['finance.view']::text[]
      WHEN 'operations' THEN ARRAY['operations.view']::text[]
      ELSE '{}'::text[]
    END
  ) AS permission;

  INSERT INTO public.platform_staff(
    user_id, department, departments, permissions, active, display_name, email_title, updated_at
  )
  VALUES (
    v_user, v_inv.departments[1], v_inv.departments, v_permissions, true,
    v_inv.display_name, v_inv.email_title, now()
  )
  ON CONFLICT(user_id) DO UPDATE
    SET department = EXCLUDED.department,
        departments = EXCLUDED.departments,
        permissions = EXCLUDED.permissions,
        active = true,
        display_name = EXCLUDED.display_name,
        email_title = EXCLUDED.email_title,
        updated_at = now();

  IF 'support' = ANY(v_inv.departments) OR 'product' = ANY(v_inv.departments) THEN
    INSERT INTO public.user_roles(user_id, role)
    VALUES (v_user, 'support')
    ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.user_roles
    WHERE user_id = v_user AND role::text = 'support';
  END IF;

  UPDATE public.platform_staff_invitations
  SET accepted_at = now()
  WHERE id = v_inv.id AND accepted_at IS NULL;

  RETURN true;
END;
$function$;
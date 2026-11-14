-- If an account holds the platform-admin role, no other platform role or
-- staff-permission path may be used to bypass the required AAL2 session.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND _user_id = auth.uid()
    AND (
      COALESCE(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      OR NOT EXISTS (
        SELECT 1
        FROM public.user_roles admin_role
        WHERE admin_role.user_id = auth.uid()
          AND admin_role.role = 'admin'::public.app_role
      )
    )
    AND EXISTS (
      SELECT 1
      FROM public.user_roles target_role
      WHERE target_role.user_id = auth.uid()
        AND target_role.role = _role
    );
$function$;

CREATE OR REPLACE FUNCTION public.claim_platform_staff_permission(p_permission text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND (
      public.has_role(auth.uid(), 'admin'::public.app_role)
      OR (
        NOT EXISTS (
          SELECT 1 FROM public.user_roles admin_role
          WHERE admin_role.user_id = auth.uid()
            AND admin_role.role = 'admin'::public.app_role
        )
        AND EXISTS (
          SELECT 1 FROM public.platform_staff s
          WHERE s.user_id = auth.uid()
            AND s.active = true
            AND p_permission = ANY(s.permissions)
        )
      )
    );
$function$;

CREATE OR REPLACE FUNCTION public.claim_platform_support()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND (
      public.has_role(auth.uid(), 'admin'::public.app_role)
      OR (
        NOT EXISTS (
          SELECT 1 FROM public.user_roles admin_role
          WHERE admin_role.user_id = auth.uid()
            AND admin_role.role = 'admin'::public.app_role
        )
        AND (
          public.has_role(auth.uid(), 'support'::public.app_role)
          OR EXISTS (
            SELECT 1
            FROM public.platform_staff ps
            WHERE ps.user_id = auth.uid()
              AND ps.active = true
              AND (
                'support.manage' = ANY(ps.permissions)
                OR 'support' = ANY(ps.departments)
              )
          )
        )
      )
    );
$function$;

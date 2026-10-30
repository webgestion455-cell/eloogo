CREATE OR REPLACE FUNCTION public.claim_platform_support()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'support')
      OR EXISTS (
        SELECT 1
        FROM public.platform_staff ps
        WHERE ps.user_id = auth.uid()
          AND ps.active = true
          AND 'support.manage' = ANY(ps.permissions)
      )
    );
$function$;

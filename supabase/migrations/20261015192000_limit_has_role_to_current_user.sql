-- Prevent authenticated users from probing whether arbitrary users hold a platform role.
-- Internal privileged functions call has_role(auth.uid(), ...), so those checks retain
-- their intended behavior while callers can only query their own role membership.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL
     AND _user_id = auth.uid()
     AND EXISTS (
       SELECT 1
       FROM public.user_roles
       WHERE user_id = auth.uid()
         AND role = _role
     );
$function$;

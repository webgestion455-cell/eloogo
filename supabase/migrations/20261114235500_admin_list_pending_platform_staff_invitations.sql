CREATE OR REPLACE FUNCTION public.admin_list_platform_staff_invitations()
RETURNS TABLE(
  id uuid,
  email text,
  display_name text,
  departments text[],
  expires_at timestamptz,
  email_title text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'forbidden' USING errcode = '42501';
  END IF;

  RETURN QUERY
  SELECT invitation.id,
         invitation.email,
         invitation.display_name,
         invitation.departments,
         invitation.expires_at,
         invitation.email_title,
         invitation.created_at
  FROM public.platform_staff_invitations invitation
  WHERE invitation.accepted_at IS NULL
    AND invitation.expires_at > now()
  ORDER BY invitation.created_at DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_list_platform_staff_invitations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_platform_staff_invitations() TO authenticated;
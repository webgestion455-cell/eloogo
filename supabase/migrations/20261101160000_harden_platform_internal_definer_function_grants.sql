-- Keep internal administrative and trigger-only SECURITY DEFINER functions off the public API.
REVOKE ALL ON FUNCTION public.admin_list_platform_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_platform_staff() TO authenticated;

REVOKE ALL ON FUNCTION public.dispatch_public_chat_reply_push() FROM PUBLIC, anon, authenticated;

-- This predicate is only meaningful for authenticated tenant owners.
REVOKE ALL ON FUNCTION public.is_support_tenant_owner(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_support_tenant_owner(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_log(_action text, _details jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.platform_audit_logs (actor_id, action, details)
  VALUES (auth.uid(), _action, coalesce(_details, '{}'::jsonb));
END
$function$;

CREATE OR REPLACE FUNCTION public.write_audit(_tenant uuid, _action text, _entity text, _details jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR _tenant IS NULL THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_tenant_member(_tenant)
     AND NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.audit_logs (tenant_id, actor_id, action, entity, details)
  VALUES (_tenant, auth.uid(), _action, _entity, coalesce(_details, '{}'::jsonb));
END
$function$;

REVOKE EXECUTE ON FUNCTION public.platform_log(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_log(text, jsonb) TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.write_audit(uuid, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.write_audit(uuid, text, text, jsonb) TO authenticated, service_role;

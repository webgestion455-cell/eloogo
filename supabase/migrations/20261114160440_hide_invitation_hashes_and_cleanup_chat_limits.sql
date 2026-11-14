CREATE OR REPLACE FUNCTION public.get_invitation_by_token_hash(p_token_hash text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'email', i.email,
    'role', i.role,
    'tenant_id', i.tenant_id,
    'accepted_at', i.accepted_at,
    'expires_at', i.expires_at
  )
  FROM public.invitations i
  WHERE i.token_hash = p_token_hash
  LIMIT 1;
$function$;
REVOKE ALL ON FUNCTION public.get_invitation_by_token_hash(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_invitation_by_token_hash(text) TO service_role;

CREATE INDEX IF NOT EXISTS tenant_chat_session_rate_limits_window_idx
  ON public.tenant_chat_session_rate_limits(window_started_at);
SELECT cron.schedule(
  'cleanup_tenant_chat_session_rate_limits',
  '17 * * * *',
  'DELETE FROM public.tenant_chat_session_rate_limits WHERE window_started_at < now() - interval ''24 hours'';'
);
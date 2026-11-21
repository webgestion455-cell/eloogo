-- effective_plan is an internal helper consumed by the SECURITY DEFINER
-- tenant_features() wrapper. Do not expose arbitrary tenant plan lookups as RPC.
revoke all on function public.effective_plan(uuid) from public, anon, authenticated;
grant execute on function public.effective_plan(uuid) to service_role;

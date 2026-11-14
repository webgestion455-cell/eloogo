-- Public satisfaction tokens are now handled by server endpoints using the service-role client.
-- Do not expose SECURITY DEFINER survey RPCs to anonymous or authenticated API callers.
revoke all on function public.create_eloogo_support_satisfaction_invite(uuid,uuid) from public,anon,authenticated;
revoke all on function public.submit_eloogo_support_satisfaction(text,integer,text) from public,anon,authenticated;
drop function if exists public.create_eloogo_support_satisfaction_invite(uuid,uuid);
drop function if exists public.submit_eloogo_support_satisfaction(text,integer,text);

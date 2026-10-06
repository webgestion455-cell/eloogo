
create or replace function public.log_action(p_tenant uuid, p_action text, p_details jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_tenant_member(p_tenant) then raise exception 'forbidden'; end if;
  if p_action not in ('customers.exported','auth.signin','site.viewed_admin') then raise exception 'invalid'; end if;
  perform public.write_audit(p_tenant, p_action, null, p_details);
end $$;
revoke execute on function public.log_action(uuid,text,jsonb) from public, anon;
grant execute on function public.log_action(uuid,text,jsonb) to authenticated;

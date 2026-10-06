create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare tid uuid; rec jsonb; prev jsonb;
begin
  rec := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  prev := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  tid := (rec->>'tenant_id')::uuid;
  if tg_table_name = 'tenants' then tid := (rec->>'id')::uuid; end if;
  -- tenant being deleted (cascade): its logs go with it
  if tg_op = 'DELETE' and not exists (select 1 from public.tenants where id = tid) then return old; end if;
  insert into public.audit_logs (tenant_id, actor_id, action, entity, details)
  values (tid, auth.uid(), lower(tg_op), tg_table_name,
    case when tg_op = 'UPDATE' and tg_table_name = 'tenant_members'
      then jsonb_build_object('user_id', rec->>'user_id', 'old_role', prev->>'role', 'new_role', rec->>'role')
      else jsonb_build_object('id', rec->>'id', 'name', coalesce(rec->>'name', rec->>'title', rec->>'code', rec->>'email')) end);
  return coalesce(new, old);
end $$;
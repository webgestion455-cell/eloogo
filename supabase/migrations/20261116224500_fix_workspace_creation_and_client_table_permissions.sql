-- Restore first-time workspace creation without bypassing tenant authorization.
-- create_tenant already establishes the owner membership in the same transaction.
-- write_audit applies the post-creation owner MFA gate, which is not yet established
-- during onboarding; record this one trusted creation event directly instead.
do $migration$
declare
  v_definition text;
  v_old text := $old$perform public.write_audit(tid,'tenant.created','tenants',jsonb_build_object('slug',lower(p_slug),'sector',p_sector));$old$;
  v_new text := $new$insert into public.audit_logs (tenant_id, actor_id, action, entity, details)
  values (tid, uid, 'tenant.created', 'tenants', jsonb_build_object('slug', lower(p_slug), 'sector', p_sector));$new$;
begin
  select pg_get_functiondef(
    'public.create_tenant(text,text,text,text,text,text,text,text,text,text,text,text,jsonb)'::regprocedure
  ) into v_definition;

  if position(v_old in v_definition) = 0 then
    raise exception 'Expected create_tenant audit call was not found; refusing to alter function';
  end if;

  execute replace(v_definition, v_old, v_new);
end;
$migration$;

-- The existing RLS policy already limits device reads to the current user.
-- Add equivalent row-level controls for the device upsert used by login tracking.
drop policy if exists user_devices_insert_self on public.user_devices;
create policy user_devices_insert_self
  on public.user_devices for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists user_devices_update_self on public.user_devices;
create policy user_devices_update_self
  on public.user_devices for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update on public.user_devices to authenticated;

-- Chat visitor details remain restricted by the existing messages.manage RLS policy.
grant select on public.tenant_chat_visitors to authenticated;

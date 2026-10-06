
alter function public.touch_updated_at() set search_path = public;
revoke execute on function public.audit_trigger() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.touch_updated_at() from public, anon, authenticated;
do $$ declare f text; begin
  foreach f in array array[
    'public.tenant_role(uuid)','public.is_tenant_member(uuid)','public.has_tenant_permission(uuid,text)','public.my_permissions(uuid)',
    'public.has_role(uuid,app_role)',
    'public.create_tenant(text,text,text,text,text,text,text,text,text,text,text,text,jsonb)','public.slug_available(text)',
    'public.publish_site(uuid)','public.restore_site_version(uuid)','public.accept_invitation(text)',
    'public.update_driver_location(uuid,double precision,double precision)','public.driver_set_status(uuid,text)','public.my_driver_orders()'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
create policy "no direct access" on public.platform_audit_logs for select to authenticated using (public.has_role(auth.uid(),'admin'));

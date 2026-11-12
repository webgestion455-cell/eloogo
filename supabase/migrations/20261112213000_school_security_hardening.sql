-- Trigger-only SECURITY DEFINER helpers are not public RPC endpoints.
revoke all on function public.school_library_stock_guard() from public,anon,authenticated;
revoke all on function public.school_validate_record_references() from public,anon,authenticated;
revoke all on function public.school_validate_tenant_links() from public,anon,authenticated;

-- The attendance mail log is server-owned and must never be directly readable by client roles.
revoke all on table public.school_parent_notification_log from public,anon,authenticated;
grant select,insert,update,delete on table public.school_parent_notification_log to service_role;

alter function public.school_touch_updated_at() set search_path=public;

drop policy if exists school_grades_insert on public.school_grades;
create policy school_grades_insert on public.school_grades for insert to authenticated
with check (public.has_tenant_permission(tenant_id,'school.manage') or
  (public.has_tenant_permission(tenant_id,'rec.grade') and entered_by=(select auth.uid()) and status in ('draft','submitted')));
drop policy if exists school_grades_update on public.school_grades;
create policy school_grades_update on public.school_grades for update to authenticated
using (public.has_tenant_permission(tenant_id,'school.manage') or
  (public.has_tenant_permission(tenant_id,'rec.grade') and entered_by=(select auth.uid()) and status in ('draft','submitted')))
with check (public.has_tenant_permission(tenant_id,'school.manage') or
  (public.has_tenant_permission(tenant_id,'rec.grade') and entered_by=(select auth.uid()) and status in ('draft','submitted')));

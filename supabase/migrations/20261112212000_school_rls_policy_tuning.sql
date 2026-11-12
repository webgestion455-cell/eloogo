-- Keep the teacher read path and admin write path separate to avoid duplicate permissive SELECT policies.
drop policy if exists school_exams_write on public.school_exams;
create policy school_exams_insert on public.school_exams for insert to authenticated
with check (public.has_tenant_permission(tenant_id,'school.manage'));
create policy school_exams_update on public.school_exams for update to authenticated
using (public.has_tenant_permission(tenant_id,'school.manage'))
with check (public.has_tenant_permission(tenant_id,'school.manage'));
create policy school_exams_delete on public.school_exams for delete to authenticated
using (public.has_tenant_permission(tenant_id,'school.manage'));

drop policy if exists school_report_cards_write on public.school_report_cards;
create policy school_report_cards_insert on public.school_report_cards for insert to authenticated
with check (public.has_tenant_permission(tenant_id,'school.manage'));
create policy school_report_cards_update on public.school_report_cards for update to authenticated
using (public.has_tenant_permission(tenant_id,'school.manage'))
with check (public.has_tenant_permission(tenant_id,'school.manage'));
create policy school_report_cards_delete on public.school_report_cards for delete to authenticated
using (public.has_tenant_permission(tenant_id,'school.manage'));

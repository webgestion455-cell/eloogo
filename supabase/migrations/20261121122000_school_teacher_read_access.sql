-- Teachers with rec.grade may read the academic reference data needed to
-- enter grades, while writes to these management tables remain school.manage-only.
create policy "school academic years grade read"
  on public.school_academic_years
  for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'rec.grade'));

create policy "school periods grade read"
  on public.school_periods
  for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'rec.grade'));

create policy "school subjects grade read"
  on public.school_subjects
  for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'rec.grade'));

create policy "school class subjects grade read"
  on public.school_class_subjects
  for select to authenticated
  using (public.has_tenant_permission(tenant_id, 'rec.grade'));

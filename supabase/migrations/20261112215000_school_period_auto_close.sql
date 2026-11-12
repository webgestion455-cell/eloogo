create or replace function public.school_close_all_expired_years()
returns integer
language plpgsql
security definer
set search_path=public
as $$
declare v_count integer;
begin
  update public.school_academic_years
    set status='closed',closed_at=coalesce(closed_at,now()),updated_at=now()
    where status='active' and ends_on < current_date;
  get diagnostics v_count = row_count;
  update public.school_periods p set status='closed'
    from public.school_academic_years y
    where p.academic_year_id=y.id and y.status='closed' and p.status <> 'closed';
  update public.school_periods set status='closed'
    where ends_on < current_date and status <> 'closed';
  update public.school_periods p set status='active'
    from public.school_academic_years y
    where p.academic_year_id=y.id and y.status='active'
      and current_date between p.starts_on and p.ends_on and p.status='planned';
  update public.school_invoices set status='overdue'
    where due_date < current_date and status in ('issued','partial');
  update public.school_library_loans set status='overdue'
    where due_at < current_date and status='borrowed';
  return v_count;
end $$;
revoke all on function public.school_close_all_expired_years() from public,anon,authenticated;
grant execute on function public.school_close_all_expired_years() to service_role;

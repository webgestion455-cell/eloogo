create or replace function public.school_validate_tenant_links()
returns trigger
language plpgsql
security definer
set search_path=public
as $$
declare i integer; v_field text; v_table text; v_id uuid; v_exists boolean;
begin
  i:=0;
  while i<tg_nargs loop
    v_field:=tg_argv[i];v_table:=tg_argv[i+1];
    v_id:=nullif(to_jsonb(new)->>v_field,'')::uuid;
    if v_id is not null then
      execute format('select exists(select 1 from public.%I where id=$1 and tenant_id=$2)',v_table)
        into v_exists using v_id,new.tenant_id;
      if not v_exists then raise exception 'invalid_tenant_link:%',v_field; end if;
    end if;
    i:=i+2;
  end loop;
  return new;
end $$;

drop trigger if exists school_period_year_tenant on public.school_periods;
create trigger school_period_year_tenant before insert or update on public.school_periods
for each row execute function public.school_validate_tenant_links('academic_year_id','school_academic_years');

drop trigger if exists school_class_subject_tenant_links on public.school_class_subjects;
create trigger school_class_subject_tenant_links before insert or update on public.school_class_subjects
for each row execute function public.school_validate_tenant_links('academic_year_id','school_academic_years','subject_id','school_subjects');

drop trigger if exists school_exam_tenant_links on public.school_exams;
create trigger school_exam_tenant_links before insert or update on public.school_exams
for each row execute function public.school_validate_tenant_links('academic_year_id','school_academic_years','period_id','school_periods','subject_id','school_subjects');

drop trigger if exists school_grade_exam_tenant on public.school_grades;
create trigger school_grade_exam_tenant before insert or update on public.school_grades
for each row execute function public.school_validate_tenant_links('exam_id','school_exams');

drop trigger if exists school_report_period_tenant on public.school_report_cards;
create trigger school_report_period_tenant before insert or update on public.school_report_cards
for each row execute function public.school_validate_tenant_links('period_id','school_periods');

drop trigger if exists school_student_guardian_tenant on public.school_student_guardians;
create trigger school_student_guardian_tenant before insert or update on public.school_student_guardians
for each row execute function public.school_validate_tenant_links('guardian_id','school_guardians');

drop trigger if exists school_invoice_line_tenant on public.school_invoice_lines;
create trigger school_invoice_line_tenant before insert or update on public.school_invoice_lines
for each row execute function public.school_validate_tenant_links('invoice_id','school_invoices');

drop trigger if exists school_payment_invoice_tenant on public.school_payments;
create trigger school_payment_invoice_tenant before insert or update on public.school_payments
for each row execute function public.school_validate_tenant_links('invoice_id','school_invoices');

drop trigger if exists school_payroll_run_tenant on public.school_payroll_items;
create trigger school_payroll_run_tenant before insert or update on public.school_payroll_items
for each row execute function public.school_validate_tenant_links('payroll_run_id','school_payroll_runs');

drop trigger if exists school_library_book_tenant on public.school_library_loans;
create trigger school_library_book_tenant before insert or update on public.school_library_loans
for each row execute function public.school_validate_tenant_links('book_id','school_library_books');

drop trigger if exists school_transport_route_tenant on public.school_transport_assignments;
create trigger school_transport_route_tenant before insert or update on public.school_transport_assignments
for each row execute function public.school_validate_tenant_links('route_id','school_transport_routes');

drop trigger if exists school_cafeteria_plan_tenant on public.school_cafeteria_orders;
create trigger school_cafeteria_plan_tenant before insert or update on public.school_cafeteria_orders
for each row execute function public.school_validate_tenant_links('plan_id','school_cafeteria_plans');

drop trigger if exists school_invoice_reminder_tenant on public.school_invoice_reminders;
create trigger school_invoice_reminder_tenant before insert or update on public.school_invoice_reminders
for each row execute function public.school_validate_tenant_links('invoice_id','school_invoices','guardian_id','school_guardians');

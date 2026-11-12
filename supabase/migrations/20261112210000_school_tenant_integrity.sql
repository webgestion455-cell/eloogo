-- Enforce tenant ownership on every reference into the generic ElooGo records table.
create or replace function public.school_validate_record_references()
returns trigger
language plpgsql
security definer
set search_path=public
as $$
declare i integer; v_field text; v_kind text; v_id uuid;
begin
  i := 0;
  while i < tg_nargs loop
    v_field := tg_argv[i];
    v_kind := tg_argv[i+1];
    v_id := nullif(to_jsonb(new)->>v_field,'')::uuid;
    if v_id is not null and not exists(
      select 1 from public.records r where r.id=v_id and r.tenant_id=new.tenant_id and r.kind=v_kind
    ) then
      raise exception 'invalid_tenant_record_reference:%',v_field;
    end if;
    i := i + 2;
  end loop;
  return new;
end $$;

drop trigger if exists school_class_subject_refs on public.school_class_subjects;
create trigger school_class_subject_refs before insert or update on public.school_class_subjects
for each row execute function public.school_validate_record_references('class_id','class','teacher_id','staff');

drop trigger if exists school_exam_refs on public.school_exams;
create trigger school_exam_refs before insert or update on public.school_exams
for each row execute function public.school_validate_record_references('class_id','class','teacher_id','staff');

drop trigger if exists school_grade_refs on public.school_grades;
create trigger school_grade_refs before insert or update on public.school_grades
for each row execute function public.school_validate_record_references('student_id','student');

drop trigger if exists school_report_card_refs on public.school_report_cards;
create trigger school_report_card_refs before insert or update on public.school_report_cards
for each row execute function public.school_validate_record_references('student_id','student');

drop trigger if exists school_student_guardian_refs on public.school_student_guardians;
create trigger school_student_guardian_refs before insert or update on public.school_student_guardians
for each row execute function public.school_validate_record_references('student_id','student');

drop trigger if exists school_invoice_refs on public.school_invoices;
create trigger school_invoice_refs before insert or update on public.school_invoices
for each row execute function public.school_validate_record_references('student_id','student');

drop trigger if exists school_staff_contract_refs on public.school_staff_contracts;
create trigger school_staff_contract_refs before insert or update on public.school_staff_contracts
for each row execute function public.school_validate_record_references('staff_id','staff');

drop trigger if exists school_staff_attendance_refs on public.school_staff_attendance;
create trigger school_staff_attendance_refs before insert or update on public.school_staff_attendance
for each row execute function public.school_validate_record_references('staff_id','staff');

drop trigger if exists school_leave_refs on public.school_leave_requests;
create trigger school_leave_refs before insert or update on public.school_leave_requests
for each row execute function public.school_validate_record_references('staff_id','staff');

drop trigger if exists school_payroll_staff_refs on public.school_payroll_items;
create trigger school_payroll_staff_refs before insert or update on public.school_payroll_items
for each row execute function public.school_validate_record_references('staff_id','staff');

drop trigger if exists school_discipline_refs on public.school_discipline_events;
create trigger school_discipline_refs before insert or update on public.school_discipline_events
for each row execute function public.school_validate_record_references('student_id','student');

drop trigger if exists school_library_loan_refs on public.school_library_loans;
create trigger school_library_loan_refs before insert or update on public.school_library_loans
for each row execute function public.school_validate_record_references('student_id','student');

drop trigger if exists school_transport_refs on public.school_transport_assignments;
create trigger school_transport_refs before insert or update on public.school_transport_assignments
for each row execute function public.school_validate_record_references('student_id','student');

drop trigger if exists school_cafeteria_refs on public.school_cafeteria_orders;
create trigger school_cafeteria_refs before insert or update on public.school_cafeteria_orders
for each row execute function public.school_validate_record_references('student_id','student');

drop trigger if exists school_document_refs on public.school_documents;
create trigger school_document_refs before insert or update on public.school_documents
for each row execute function public.school_validate_record_references('student_id','student','staff_id','staff');

-- Close overdue library loans and mark unpaid school invoices every day.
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
  update public.school_invoices set status='overdue'
    where due_date < current_date and status in ('issued','partial');
  update public.school_library_loans set status='overdue'
    where due_at < current_date and status='borrowed';
  return v_count;
end $$;
revoke all on function public.school_close_all_expired_years() from public,anon,authenticated;
grant execute on function public.school_close_all_expired_years() to service_role;

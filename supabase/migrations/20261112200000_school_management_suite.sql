-- ElooGo School Management Suite: normalized academic, finance, HR, campus and import data.
-- Additive only: existing records/tuition data are not deleted or rewritten.

create table if not exists public.school_academic_years (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  starts_on date not null,
  ends_on date not null,
  status text not null default 'planned' check (status in ('planned','active','closed')),
  closed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on > starts_on),
  unique (tenant_id, name),
  unique (tenant_id, id)
);
create unique index if not exists school_one_active_year_per_tenant on public.school_academic_years(tenant_id) where status='active';

create table if not exists public.school_periods (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  academic_year_id uuid not null references public.school_academic_years(id) on delete cascade,
  name text not null,
  period_type text not null check (period_type in ('semester','trimester','term','quarter')),
  starts_on date not null,
  ends_on date not null,
  status text not null default 'planned' check (status in ('planned','active','closed')),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on),
  unique (tenant_id, academic_year_id, name),
  unique (tenant_id, id)
);

create table if not exists public.school_subjects (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  code text,
  name text not null,
  category text,
  default_coefficient numeric(7,2) not null default 1 check (default_coefficient > 0 and default_coefficient <= 100),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, name),
  unique (tenant_id, id)
);

create table if not exists public.school_class_subjects (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  academic_year_id uuid not null references public.school_academic_years(id) on delete cascade,
  class_id uuid not null references public.records(id) on delete cascade,
  subject_id uuid not null references public.school_subjects(id) on delete cascade,
  teacher_id uuid references public.records(id) on delete set null,
  coefficient numeric(7,2) not null default 1 check (coefficient > 0 and coefficient <= 100),
  weekly_hours numeric(5,2) check (weekly_hours is null or (weekly_hours >= 0 and weekly_hours <= 60)),
  created_at timestamptz not null default now(),
  unique (tenant_id, academic_year_id, class_id, subject_id)
);

create table if not exists public.school_exams (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  academic_year_id uuid not null references public.school_academic_years(id) on delete cascade,
  period_id uuid not null references public.school_periods(id) on delete cascade,
  class_id uuid not null references public.records(id) on delete cascade,
  subject_id uuid not null references public.school_subjects(id) on delete restrict,
  teacher_id uuid references public.records(id) on delete set null,
  title text not null,
  exam_type text not null default 'devoir' check (exam_type in ('devoir','composition','examen','oral','pratique','projet','autre')),
  exam_date date not null,
  max_score numeric(7,2) not null default 20 check (max_score > 0 and max_score <= 1000),
  status text not null default 'planned' check (status in ('planned','open','submitted','validated','published','cancelled')),
  created_by uuid references auth.users(id) on delete set null,
  validated_by uuid references auth.users(id) on delete set null,
  validated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.school_grades (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  exam_id uuid not null references public.school_exams(id) on delete cascade,
  student_id uuid not null references public.records(id) on delete cascade,
  score numeric(7,2) not null check (score >= 0),
  comment text,
  status text not null default 'draft' check (status in ('draft','submitted','validated','published')),
  entered_by uuid references auth.users(id) on delete set null,
  validated_by uuid references auth.users(id) on delete set null,
  validated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, exam_id, student_id)
);

create table if not exists public.school_report_cards (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  period_id uuid not null references public.school_periods(id) on delete cascade,
  student_id uuid not null references public.records(id) on delete cascade,
  average numeric(7,3) not null,
  rank integer not null check (rank > 0),
  subject_results jsonb not null default '[]'::jsonb,
  appreciation text,
  attendance_summary jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','validated','published')),
  generated_at timestamptz not null default now(),
  published_at timestamptz,
  unique (tenant_id, period_id, student_id)
);

create table if not exists public.school_guardians (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  full_name text not null,
  email text not null,
  phone text,
  address text,
  auth_user_id uuid references auth.users(id) on delete set null,
  relationship text,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create unique index if not exists school_guardian_email_unique on public.school_guardians(tenant_id, lower(email));

create table if not exists public.school_student_guardians (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  student_id uuid not null references public.records(id) on delete cascade,
  guardian_id uuid not null references public.school_guardians(id) on delete cascade,
  relationship text,
  is_primary boolean not null default false,
  receives_billing boolean not null default true,
  receives_academic boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (tenant_id, student_id, guardian_id)
);

create table if not exists public.school_invoices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  student_id uuid not null references public.records(id) on delete restrict,
  invoice_number text not null,
  issue_date date not null default current_date,
  due_date date,
  currency text not null default 'XOF',
  subtotal numeric(14,2) not null default 0 check (subtotal >= 0),
  discount numeric(14,2) not null default 0 check (discount >= 0),
  total numeric(14,2) not null default 0 check (total >= 0),
  paid_total numeric(14,2) not null default 0 check (paid_total >= 0 and paid_total <= total),
  status text not null default 'draft' check (status in ('draft','issued','partial','paid','overdue','cancelled')),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (tenant_id, invoice_number),
  unique (tenant_id, id)
);

create table if not exists public.school_invoice_lines (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  invoice_id uuid not null references public.school_invoices(id) on delete cascade,
  description text not null,
  quantity numeric(10,2) not null default 1 check (quantity > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  amount numeric(14,2) generated always as (round(quantity * unit_price, 2)) stored
);

create table if not exists public.school_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  invoice_id uuid not null references public.school_invoices(id) on delete restrict,
  payment_number text not null,
  amount numeric(14,2) not null check (amount > 0),
  currency text not null default 'XOF',
  method text not null check (method in ('cash','mobile_money','bank_transfer','card','cheque','other')),
  reference text,
  paid_at timestamptz not null default now(),
  received_by uuid references auth.users(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  unique (tenant_id, payment_number)
);

create table if not exists public.school_staff_contracts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  staff_id uuid not null references public.records(id) on delete cascade,
  contract_type text not null check (contract_type in ('permanent','fixed_term','part_time','hourly','internship','consultant','other')),
  job_title text not null,
  starts_on date not null,
  ends_on date,
  salary numeric(14,2) not null default 0 check (salary >= 0),
  currency text not null default 'XOF',
  status text not null default 'active' check (status in ('draft','active','ended','terminated')),
  document_path text,
  notes text,
  created_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);

create table if not exists public.school_staff_attendance (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  staff_id uuid not null references public.records(id) on delete cascade,
  attendance_date date not null,
  status text not null check (status in ('present','absent','late','authorized_absence','sick_leave')),
  minutes_late integer not null default 0 check (minutes_late >= 0),
  note text,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (tenant_id, staff_id, attendance_date)
);

create table if not exists public.school_leave_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  staff_id uuid not null references public.records(id) on delete cascade,
  leave_type text not null check (leave_type in ('annual','sick','family','maternity','unpaid','other')),
  starts_on date not null,
  ends_on date not null,
  reason text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

create table if not exists public.school_payroll_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  currency text not null default 'XOF',
  status text not null default 'draft' check (status in ('draft','approved','paid','cancelled')),
  total_amount numeric(14,2) not null default 0 check (total_amount >= 0),
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  check (period_end >= period_start),
  unique (tenant_id, period_start, period_end)
);

create table if not exists public.school_payroll_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  payroll_run_id uuid not null references public.school_payroll_runs(id) on delete cascade,
  staff_id uuid not null references public.records(id) on delete restrict,
  base_salary numeric(14,2) not null default 0 check (base_salary >= 0),
  bonuses numeric(14,2) not null default 0 check (bonuses >= 0),
  deductions numeric(14,2) not null default 0 check (deductions >= 0),
  net_amount numeric(14,2) generated always as (base_salary + bonuses - deductions) stored,
  payment_reference text,
  status text not null default 'pending' check (status in ('pending','paid')),
  unique (tenant_id, payroll_run_id, staff_id)
);

create table if not exists public.school_discipline_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  student_id uuid not null references public.records(id) on delete cascade,
  event_date date not null default current_date,
  category text not null check (category in ('incident','warning','sanction','commendation','meeting','other')),
  severity text not null default 'low' check (severity in ('low','medium','high')),
  description text not null,
  action_taken text,
  parent_notified_at timestamptz,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.school_library_books (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  isbn text,
  title text not null,
  author text,
  category text,
  total_copies integer not null default 1 check (total_copies >= 0),
  available_copies integer not null default 1 check (available_copies >= 0 and available_copies <= total_copies),
  shelf text,
  created_at timestamptz not null default now()
);

create table if not exists public.school_library_loans (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  book_id uuid not null references public.school_library_books(id) on delete restrict,
  student_id uuid not null references public.records(id) on delete restrict,
  borrowed_at date not null default current_date,
  due_at date not null,
  returned_at date,
  status text not null default 'borrowed' check (status in ('borrowed','returned','overdue','lost')),
  created_at timestamptz not null default now(),
  check (returned_at is null or returned_at >= borrowed_at)
);

create table if not exists public.school_transport_routes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  vehicle text,
  driver_name text,
  driver_phone text,
  pickup_points jsonb not null default '[]'::jsonb,
  fee numeric(14,2) not null default 0 check (fee >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, name)
);

create table if not exists public.school_transport_assignments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  route_id uuid not null references public.school_transport_routes(id) on delete cascade,
  student_id uuid not null references public.records(id) on delete cascade,
  pickup_point text,
  starts_on date not null default current_date,
  ends_on date,
  status text not null default 'active' check (status in ('active','paused','ended')),
  unique (tenant_id, route_id, student_id),
  check (ends_on is null or ends_on >= starts_on)
);

create table if not exists public.school_cafeteria_plans (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  description text,
  price numeric(14,2) not null default 0 check (price >= 0),
  meals_per_week integer not null default 5 check (meals_per_week between 1 and 14),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, name)
);

create table if not exists public.school_cafeteria_orders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  plan_id uuid not null references public.school_cafeteria_plans(id) on delete restrict,
  student_id uuid not null references public.records(id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  status text not null default 'active' check (status in ('active','paused','completed','cancelled')),
  paid boolean not null default false,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

create table if not exists public.school_documents (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  student_id uuid references public.records(id) on delete cascade,
  staff_id uuid references public.records(id) on delete cascade,
  title text not null,
  document_type text not null default 'other',
  storage_path text not null,
  visibility text not null default 'staff' check (visibility in ('staff','guardian','private')),
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (student_id is not null or staff_id is not null)
);

create table if not exists public.school_import_batches (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  entity_type text not null check (entity_type in ('student','class','staff','grade','guardian','fee')),
  file_name text not null,
  total_rows integer not null default 0,
  imported_rows integer not null default 0,
  skipped_rows integer not null default 0,
  error_rows integer not null default 0,
  status text not null default 'completed' check (status in ('previewed','completed','completed_with_errors','failed')),
  mapping jsonb not null default '{}'::jsonb,
  error_report jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- RLS: every row is tenant-scoped. More permissive teacher/finance roles receive only
-- the specific domain permission, while school.manage remains the director/admin key.
do $$
declare t text; p text;
begin
  foreach t in array array[
    'school_academic_years','school_periods','school_subjects','school_class_subjects',
    'school_exams','school_grades','school_report_cards','school_guardians','school_student_guardians',
    'school_invoices','school_invoice_lines','school_payments','school_staff_contracts',
    'school_staff_attendance','school_leave_requests','school_payroll_runs','school_payroll_items',
    'school_discipline_events','school_library_books','school_library_loans','school_transport_routes',
    'school_transport_assignments','school_cafeteria_plans','school_cafeteria_orders','school_documents',
    'school_import_batches'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    p := case
      when t in ('school_invoices','school_invoice_lines','school_payments') then 'billing.manage'
      when t in ('school_staff_contracts','school_staff_attendance','school_leave_requests','school_payroll_runs','school_payroll_items') then 'team.manage'
      when t in ('school_grades','school_exams','school_report_cards') then 'rec.grade'
      when t in ('school_guardians','school_student_guardians','school_discipline_events','school_library_books','school_library_loans','school_transport_routes','school_transport_assignments','school_cafeteria_plans','school_cafeteria_orders','school_documents','school_import_batches') then 'school.manage'
      else 'school.manage'
    end;
    execute format('drop policy if exists %I on public.%I', t||'_tenant_access', t);
    if t in ('school_grades','school_exams','school_report_cards') then
      execute format(
        'create policy %I on public.%I for all to authenticated using (public.has_tenant_permission(tenant_id, %L) or public.has_tenant_permission(tenant_id, %L)) with check (public.has_tenant_permission(tenant_id, %L) or public.has_tenant_permission(tenant_id, %L))',
        t||'_tenant_access', t, 'school.manage', 'rec.grade', 'school.manage', 'rec.grade'
      );
    else
      execute format(
        'create policy %I on public.%I for all to authenticated using (public.has_tenant_permission(tenant_id, %L)) with check (public.has_tenant_permission(tenant_id, %L))',
        t||'_tenant_access', t, p, p
      );
    end if;
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

create index if not exists school_periods_year_idx on public.school_periods(tenant_id, academic_year_id, starts_on);
create index if not exists school_class_subjects_class_idx on public.school_class_subjects(tenant_id, class_id, academic_year_id);
create index if not exists school_exams_calendar_idx on public.school_exams(tenant_id, exam_date, class_id);
create index if not exists school_grades_student_idx on public.school_grades(tenant_id, student_id, exam_id);
create index if not exists school_report_cards_period_idx on public.school_report_cards(tenant_id, period_id, student_id);
create index if not exists school_invoices_student_idx on public.school_invoices(tenant_id, student_id, status);
create index if not exists school_payments_invoice_idx on public.school_payments(tenant_id, invoice_id, paid_at);
create index if not exists school_staff_contracts_staff_idx on public.school_staff_contracts(tenant_id, staff_id, status);
create index if not exists school_leave_requests_status_idx on public.school_leave_requests(tenant_id, status, starts_on);
create index if not exists school_library_loans_due_idx on public.school_library_loans(tenant_id, due_at, status);
create index if not exists school_transport_assignments_student_idx on public.school_transport_assignments(tenant_id, student_id);
create index if not exists school_cafeteria_orders_student_idx on public.school_cafeteria_orders(tenant_id, student_id, starts_on);
create index if not exists school_documents_student_idx on public.school_documents(tenant_id, student_id);
create index if not exists school_import_batches_created_idx on public.school_import_batches(tenant_id, created_at desc);

-- A validated-only weighted report-card calculation. Scores are normalized to /20;
-- ranks are computed within the student's class, never across the whole school.
create or replace function public.school_generate_report_cards(p_tenant uuid, p_period uuid, p_class uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare v_count integer := 0;
begin
  if not public.has_tenant_permission(p_tenant, 'school.manage') then
    raise exception 'forbidden';
  end if;

  with subject_rows as (
    select g.student_id, e.subject_id, s.name as subject_name,
      round((g.score / e.max_score) * 20, 3) as score20,
      coalesce(cs.coefficient, s.default_coefficient, 1)::numeric as coefficient,
      count(*) as assessments
    from public.school_grades g
    join public.school_exams e on e.id = g.exam_id and e.tenant_id = p_tenant
    join public.school_subjects s on s.id = e.subject_id and s.tenant_id = p_tenant
    left join public.school_class_subjects cs
      on cs.tenant_id = p_tenant and cs.academic_year_id = e.academic_year_id
      and cs.class_id = e.class_id and cs.subject_id = e.subject_id
    where g.tenant_id = p_tenant and e.period_id = p_period and e.class_id = p_class
      and g.status in ('validated','published') and e.status in ('validated','published')
    group by g.student_id,e.subject_id,s.name,cs.coefficient,s.default_coefficient,e.max_score,g.score
  ), subject_averages as (
    select student_id, subject_id, subject_name, coefficient,
      round(avg(score20),3) as average, sum(assessments)::integer as assessments
    from subject_rows group by student_id,subject_id,subject_name,coefficient
  ), student_averages as (
    select student_id,
      round(sum(average*coefficient)/nullif(sum(coefficient),0),3) as average,
      jsonb_agg(jsonb_build_object('subject_id',subject_id,'subject',subject_name,'average',average,'coefficient',coefficient,'assessments',assessments) order by subject_name) as breakdown
    from subject_averages group by student_id
  ), ranked as (
    select sa.*, dense_rank() over(order by sa.average desc)::integer as class_rank
    from student_averages sa
  )
  insert into public.school_report_cards(tenant_id,period_id,student_id,average,rank,subject_results,appreciation,attendance_summary,status,generated_at)
  select p_tenant,p_period,student_id,average,class_rank,breakdown,
    case when average>=16 then 'Très bien' when average>=14 then 'Bien' when average>=12 then 'Assez bien' when average>=10 then 'Passable' else 'Insuffisant' end,
    jsonb_build_object(
      'absences',(select count(*) from public.records a where a.tenant_id=p_tenant and a.kind='attendance' and a.data->>'student_id'=ranked.student_id::text and a.status in ('absent','absence justifiée')),
      'retards',(select count(*) from public.records a where a.tenant_id=p_tenant and a.kind='attendance' and a.data->>'student_id'=ranked.student_id::text and a.status='retard')
    ),'draft',now() from ranked
  on conflict (tenant_id,period_id,student_id) do update
    set average=excluded.average, rank=excluded.rank, subject_results=excluded.subject_results,
        appreciation=excluded.appreciation, attendance_summary=excluded.attendance_summary, generated_at=now()
    where public.school_report_cards.status <> 'published';

  get diagnostics v_count = row_count;
  return jsonb_build_object('generated',v_count);
end $$;
grant execute on function public.school_generate_report_cards(uuid,uuid,uuid) to authenticated;

-- Invoice totals are recomputed from lines/payments by this atomic RPC.
create or replace function public.school_record_payment(
  p_tenant uuid, p_invoice uuid, p_amount numeric, p_method text, p_reference text default null, p_notes text default null
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare v_invoice public.school_invoices%rowtype; v_paid numeric; v_total numeric; v_number text; v_payment public.school_payments%rowtype;
begin
  if not (public.has_tenant_permission(p_tenant,'school.manage') or public.has_tenant_permission(p_tenant,'billing.manage')) then raise exception 'forbidden'; end if;
  if p_amount <= 0 then raise exception 'invalid_amount'; end if;
  select * into v_invoice from public.school_invoices where id=p_invoice and tenant_id=p_tenant for update;
  if not found or v_invoice.status in ('draft','cancelled') then raise exception 'invoice_not_payable'; end if;
  if p_amount > v_invoice.total - v_invoice.paid_total then raise exception 'amount_exceeds_balance'; end if;
  v_number := 'REC-' || to_char(now(),'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
  insert into public.school_payments(tenant_id,invoice_id,payment_number,amount,currency,method,reference,received_by,notes)
  values(p_tenant,p_invoice,v_number,p_amount,v_invoice.currency,p_method,p_reference,auth.uid(),p_notes)
  returning * into v_payment;
  v_paid := v_invoice.paid_total + p_amount;
  update public.school_invoices set paid_total=v_paid,
    status=case when v_paid >= total then 'paid' else 'partial' end
    where id=p_invoice and tenant_id=p_tenant;
  return jsonb_build_object('payment_id',v_payment.id,'receipt_number',v_number,'paid_total',v_paid,'balance',v_invoice.total-v_paid);
end $$;
grant execute on function public.school_record_payment(uuid,uuid,numeric,text,text,text) to authenticated;

create or replace function public.school_close_academic_year(p_tenant uuid,p_year uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare v_count integer;
begin
  if not public.has_tenant_permission(p_tenant,'school.manage') then raise exception 'forbidden'; end if;
  update public.school_academic_years set status='closed',closed_at=now(),updated_at=now()
    where id=p_year and tenant_id=p_tenant and status <> 'closed';
  get diagnostics v_count = row_count;
  update public.school_periods set status='closed'
    where tenant_id=p_tenant and academic_year_id=p_year and status <> 'closed';
  return jsonb_build_object('closed',v_count=1);
end $$;
grant execute on function public.school_close_academic_year(uuid,uuid) to authenticated;


-- Per-school matricule counter. The counter is locked atomically to avoid duplicate IDs.
create table if not exists public.school_matricule_counters (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  academic_year integer not null,
  last_value bigint not null default 0 check (last_value >= 0),
  primary key (tenant_id, academic_year)
);
alter table public.school_matricule_counters enable row level security;
create policy school_matricule_counters_manage on public.school_matricule_counters
  for all to authenticated using (public.has_tenant_permission(tenant_id,'school.manage'))
  with check (public.has_tenant_permission(tenant_id,'school.manage'));
grant select,insert,update,delete on public.school_matricule_counters to authenticated;

create or replace function public.school_next_matricule(p_tenant uuid)
returns text
language plpgsql
security invoker
set search_path = public
as $$
declare v_year integer := extract(year from current_date)::integer; v_next bigint;
begin
  if not public.has_tenant_permission(p_tenant,'school.manage') then raise exception 'forbidden'; end if;
  insert into public.school_matricule_counters(tenant_id,academic_year,last_value)
  values(p_tenant,v_year,1)
  on conflict (tenant_id,academic_year) do update
    set last_value=public.school_matricule_counters.last_value+1
  returning last_value into v_next;
  return 'ELG-' || v_year::text || '-' || lpad(v_next::text,5,'0');
end $$;
grant execute on function public.school_next_matricule(uuid) to authenticated;

create or replace function public.school_close_expired_years(p_tenant uuid)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare v_count integer;
begin
  if not public.has_tenant_permission(p_tenant,'school.manage') then raise exception 'forbidden'; end if;
  update public.school_academic_years
    set status='closed',closed_at=coalesce(closed_at,now()),updated_at=now()
    where tenant_id=p_tenant and status='active' and ends_on < current_date;
  get diagnostics v_count = row_count;
  update public.school_periods p set status='closed'
    from public.school_academic_years y
    where p.tenant_id=p_tenant and p.academic_year_id=y.id
      and y.status='closed' and p.status <> 'closed';
  return v_count;
end $$;
grant execute on function public.school_close_expired_years(uuid) to authenticated;

create or replace function public.school_create_invoice(
  p_tenant uuid, p_student uuid, p_due_date date, p_currency text, p_lines jsonb, p_notes text default null
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare v_id uuid; v_no text; v_total numeric(14,2);
begin
  if not (public.has_tenant_permission(p_tenant,'school.manage') or public.has_tenant_permission(p_tenant,'billing.manage')) then raise exception 'forbidden'; end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 50 then raise exception 'invalid_invoice_lines'; end if;
  if not exists(select 1 from public.records where id=p_student and tenant_id=p_tenant and kind='student') then raise exception 'invalid_student'; end if;
  if exists(select 1 from jsonb_array_elements(p_lines) x where length(trim(coalesce(x->>'description',''))) not between 1 and 240
    or coalesce((x->>'quantity')::numeric,0) <= 0 or coalesce((x->>'unit_price')::numeric,-1) < 0) then raise exception 'invalid_invoice_lines'; end if;
  v_total := (select coalesce(sum(round((x->>'quantity')::numeric * (x->>'unit_price')::numeric,2)),0) from jsonb_array_elements(p_lines) x);
  v_no := 'FAC-' || to_char(now(),'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
  insert into public.school_invoices(tenant_id,student_id,invoice_number,issue_date,due_date,currency,subtotal,total,status,notes,created_by)
    values(p_tenant,p_student,v_no,current_date,p_due_date,coalesce(nullif(p_currency,''),'XOF'),v_total,v_total,'issued',p_notes,auth.uid())
    returning id into v_id;
  insert into public.school_invoice_lines(tenant_id,invoice_id,description,quantity,unit_price)
    select p_tenant,v_id,x->>'description',(x->>'quantity')::numeric,(x->>'unit_price')::numeric from jsonb_array_elements(p_lines) x;
  return jsonb_build_object('invoice_id',v_id,'invoice_number',v_no,'total',v_total);
end $$;
grant execute on function public.school_create_invoice(uuid,uuid,date,text,jsonb,text) to authenticated;

-- Protect grade integrity: a score cannot exceed the exam's configured maximum.
create or replace function public.school_validate_grade_score()
returns trigger language plpgsql set search_path=public as $$
declare v_max numeric;
begin
  select max_score into v_max from public.school_exams where id=new.exam_id and tenant_id=new.tenant_id;
  if v_max is null then raise exception 'invalid_exam'; end if;
  if new.score > v_max then raise exception 'score_exceeds_max'; end if;
  return new;
end $$;
drop trigger if exists school_grade_score_guard on public.school_grades;
create trigger school_grade_score_guard before insert or update of score,exam_id on public.school_grades
for each row execute function public.school_validate_grade_score();

-- Keep timestamps current for all editable core school entities.
create or replace function public.school_touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at=now(); return new; end $$;
drop trigger if exists school_year_touch on public.school_academic_years;
create trigger school_year_touch before update on public.school_academic_years for each row execute function public.school_touch_updated_at();
drop trigger if exists school_exam_touch on public.school_exams;
create trigger school_exam_touch before update on public.school_exams for each row execute function public.school_touch_updated_at();
drop trigger if exists school_grade_touch on public.school_grades;
create trigger school_grade_touch before update on public.school_grades for each row execute function public.school_touch_updated_at();


-- Grant the dedicated school administration capability to operational school admins.
insert into public.role_permissions(sector,role,permission)
values
  ('school','director','school.manage'),
  ('school','secretary','school.manage'),
  ('school','accountant','school.manage')
on conflict (sector,role,permission) do nothing;


-- Family portal: one guardian credential securely links multiple siblings.
alter table public.school_guardians
  add column if not exists portal_code_hash text,
  add column if not exists portal_attempts integer not null default 0,
  add column if not exists portal_window_started_at timestamptz,
  add column if not exists portal_code_updated_at timestamptz;

create or replace function public.school_create_guardian(
  p_tenant uuid,p_student uuid,p_full_name text,p_email text,p_phone text,p_relationship text,p_code text
) returns uuid
language plpgsql
security invoker
set search_path=public
as $$
declare v_guardian uuid;
begin
  if not public.has_tenant_permission(p_tenant,'school.manage') then raise exception 'forbidden'; end if;
  if length(trim(coalesce(p_full_name,''))) not between 2 and 120
    or length(trim(coalesce(p_email,''))) not between 5 and 254
    or length(trim(coalesce(p_code,''))) not between 8 and 40 then raise exception 'invalid_guardian'; end if;
  if not exists(select 1 from public.records where id=p_student and tenant_id=p_tenant and kind='student') then raise exception 'invalid_student'; end if;
  insert into public.school_guardians(tenant_id,full_name,email,phone,relationship)
  values(p_tenant,trim(p_full_name),lower(trim(p_email)),nullif(trim(p_phone),''),nullif(trim(p_relationship),'')) on conflict do nothing;
  select id into v_guardian from public.school_guardians
    where tenant_id=p_tenant and lower(email)=lower(trim(p_email)) for update;
  update public.school_guardians set full_name=trim(p_full_name),phone=nullif(trim(p_phone),''),
    relationship=nullif(trim(p_relationship),''),
    portal_code_hash=extensions.crypt(trim(p_code),extensions.gen_salt('bf',12)),
    portal_attempts=0,portal_window_started_at=now(),portal_code_updated_at=now()
    where id=v_guardian and tenant_id=p_tenant;
  insert into public.school_student_guardians(tenant_id,student_id,guardian_id,relationship,is_primary)
  values(p_tenant,p_student,v_guardian,nullif(trim(p_relationship),''),true)
  on conflict(tenant_id,student_id,guardian_id) do update set relationship=excluded.relationship,is_primary=true;
  return v_guardian;
end $$;
grant execute on function public.school_create_guardian(uuid,uuid,text,text,text,text,text) to authenticated;

create or replace function public.get_school_family_portal(p_slug text,p_email text,p_code text)
returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare v_tenant record; v_guardian public.school_guardians%rowtype; v_result jsonb;
begin
  if length(trim(coalesce(p_email,''))) not between 5 and 254
    or length(trim(coalesce(p_code,''))) not between 8 and 40 then
    perform pg_sleep(0.5); return null;
  end if;
  select id,name,slug,status,sector,currency into v_tenant
    from public.tenants where slug=lower(trim(p_slug));
  if v_tenant.id is null or v_tenant.sector <> 'school' or v_tenant.status <> 'active' then
    perform pg_sleep(0.5); return null;
  end if;
  select * into v_guardian from public.school_guardians
    where tenant_id=v_tenant.id and lower(email)=lower(trim(p_email)) for update;
  if not found or v_guardian.portal_code_hash is null then
    perform pg_sleep(0.5); return null;
  end if;
  if v_guardian.portal_window_started_at is not null
    and v_guardian.portal_window_started_at > now()-interval '15 minutes'
    and v_guardian.portal_attempts >= 10 then
    perform pg_sleep(0.5); return null;
  end if;
  if extensions.crypt(trim(p_code),v_guardian.portal_code_hash) <> v_guardian.portal_code_hash then
    update public.school_guardians set
      portal_attempts=case when portal_window_started_at is null or portal_window_started_at < now()-interval '15 minutes' then 1 else portal_attempts+1 end,
      portal_window_started_at=case when portal_window_started_at is null or portal_window_started_at < now()-interval '15 minutes' then now() else portal_window_started_at end
    where id=v_guardian.id;
    perform pg_sleep(0.5); return null;
  end if;
  update public.school_guardians set portal_attempts=0,portal_window_started_at=now() where id=v_guardian.id;
  select jsonb_build_object(
    'school',jsonb_build_object('name',v_tenant.name,'slug',v_tenant.slug,'currency',v_tenant.currency),
    'guardian',jsonb_build_object('name',v_guardian.full_name,'email',v_guardian.email),
    'children',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',s.id,'name',s.title,'matricule',s.data->>'matricule',
        'class',c.title,
        'report_cards',coalesce((select jsonb_agg(jsonb_build_object('period',p.name,'average',rc.average,'rank',rc.rank,'subjects',rc.subject_results) order by p.starts_on desc)
          from public.school_report_cards rc join public.school_periods p on p.id=rc.period_id
          where rc.tenant_id=v_tenant.id and rc.student_id=s.id and rc.status='published'),'[]'::jsonb),
        'attendance',jsonb_build_object(
          'absences',(select count(*) from public.records a where a.tenant_id=v_tenant.id and a.kind='attendance' and a.data->>'student_id'=s.id::text and a.status in ('absent','absence justifiée')),
          'late',(select count(*) from public.records a where a.tenant_id=v_tenant.id and a.kind='attendance' and a.data->>'student_id'=s.id::text and a.status='retard')
        ),
        'invoices',coalesce((select jsonb_agg(jsonb_build_object('number',i.invoice_number,'total',i.total,'paid',i.paid_total,'balance',i.total-i.paid_total,'status',i.status,'due_date',i.due_date) order by i.issue_date desc)
          from public.school_invoices i where i.tenant_id=v_tenant.id and i.student_id=s.id and i.status <> 'cancelled'),'[]'::jsonb)
      ) order by s.title)
      from public.school_student_guardians sg
      join public.records s on s.id=sg.student_id and s.tenant_id=sg.tenant_id and s.kind='student'
      left join public.records c on c.id::text=s.data->>'class' and c.tenant_id=s.tenant_id and c.kind='class'
      where sg.tenant_id=v_tenant.id and sg.guardian_id=v_guardian.id
    ),'[]'::jsonb)
  ) into v_result;
  return v_result;
end $$;
grant execute on function public.get_school_family_portal(text,text,text) to anon,authenticated;

-- Prevent teachers from validating grades or altering exams/report cards.
create or replace function public.school_guard_grade_validation()
returns trigger language plpgsql security invoker set search_path=public as $$
begin
  if new.status in ('validated','published') and not public.has_tenant_permission(new.tenant_id,'school.manage') then
    raise exception 'grade_validation_requires_school_admin';
  end if;
  return new;
end $$;
drop trigger if exists school_grade_validation_guard on public.school_grades;
create trigger school_grade_validation_guard before insert or update on public.school_grades
for each row execute function public.school_guard_grade_validation();


alter table public.school_report_cards add column if not exists created_at timestamptz not null default now();
alter table public.school_payroll_items drop constraint if exists school_payroll_items_net_nonnegative;
alter table public.school_payroll_items add constraint school_payroll_items_net_nonnegative check (deductions <= base_salary + bonuses);

create or replace function public.school_activate_academic_year(p_tenant uuid,p_year uuid)
returns jsonb
language plpgsql
security invoker
set search_path=public
as $$
declare v_start date; v_end date;
begin
  if not public.has_tenant_permission(p_tenant,'school.manage') then raise exception 'forbidden'; end if;
  select starts_on,ends_on into v_start,v_end from public.school_academic_years
    where tenant_id=p_tenant and id=p_year and status <> 'closed' for update;
  if not found then raise exception 'academic_year_not_found_or_closed'; end if;
  update public.school_academic_years set status='planned'
    where tenant_id=p_tenant and status='active' and id<>p_year;
  update public.school_academic_years set status='active'
    where tenant_id=p_tenant and id=p_year;
  update public.school_periods set status=case when current_date between starts_on and ends_on then 'active' else 'planned' end
    where tenant_id=p_tenant and academic_year_id=p_year and status <> 'closed';
  return jsonb_build_object('active',true);
end $$;
grant execute on function public.school_activate_academic_year(uuid,uuid) to authenticated;

-- Private document storage, partitioned by tenant folder.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('school-documents','school-documents',false,15728640,
  array['application/pdf','image/jpeg','image/png','image/webp','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public=false,file_size_limit=15728640;
drop policy if exists school_documents_storage_read on storage.objects;
create policy school_documents_storage_read on storage.objects for select to authenticated
using (bucket_id='school-documents' and public.has_tenant_permission(((storage.foldername(name))[1])::uuid,'school.manage'));
drop policy if exists school_documents_storage_insert on storage.objects;
create policy school_documents_storage_insert on storage.objects for insert to authenticated
with check (bucket_id='school-documents' and public.has_tenant_permission(((storage.foldername(name))[1])::uuid,'school.manage'));
drop policy if exists school_documents_storage_delete on storage.objects;
create policy school_documents_storage_delete on storage.objects for delete to authenticated
using (bucket_id='school-documents' and public.has_tenant_permission(((storage.foldername(name))[1])::uuid,'school.manage'));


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
  return v_count;
end $$;
revoke all on function public.school_close_all_expired_years() from public,anon,authenticated;
grant execute on function public.school_close_all_expired_years() to service_role;

do $$
declare v_job bigint;
begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    select jobid into v_job from cron.job where jobname='eloogo-school-year-auto-close' limit 1;
    if v_job is not null then perform cron.unschedule(v_job); end if;
    perform cron.schedule('eloogo-school-year-auto-close','5 0 * * *','select public.school_close_all_expired_years();');
  end if;
end $$;


-- Teachers can enter and submit their own grades, but only school administrators can validate.
drop policy if exists school_grades_tenant_access on public.school_grades;
create policy school_grades_read on public.school_grades for select to authenticated
using (public.has_tenant_permission(tenant_id,'school.manage') or public.has_tenant_permission(tenant_id,'rec.grade'));
create policy school_grades_insert on public.school_grades for insert to authenticated
with check (public.has_tenant_permission(tenant_id,'school.manage') or
  (public.has_tenant_permission(tenant_id,'rec.grade') and entered_by=auth.uid() and status in ('draft','submitted')));
create policy school_grades_update on public.school_grades for update to authenticated
using (public.has_tenant_permission(tenant_id,'school.manage') or
  (public.has_tenant_permission(tenant_id,'rec.grade') and entered_by=auth.uid() and status in ('draft','submitted')))
with check (public.has_tenant_permission(tenant_id,'school.manage') or
  (public.has_tenant_permission(tenant_id,'rec.grade') and entered_by=auth.uid() and status in ('draft','submitted')));
create policy school_grades_delete on public.school_grades for delete to authenticated
using (public.has_tenant_permission(tenant_id,'school.manage'));

drop policy if exists school_exams_tenant_access on public.school_exams;
create policy school_exams_read on public.school_exams for select to authenticated
using (public.has_tenant_permission(tenant_id,'school.manage') or public.has_tenant_permission(tenant_id,'rec.grade'));
create policy school_exams_write on public.school_exams for all to authenticated
using (public.has_tenant_permission(tenant_id,'school.manage'))
with check (public.has_tenant_permission(tenant_id,'school.manage'));

drop policy if exists school_report_cards_tenant_access on public.school_report_cards;
create policy school_report_cards_read on public.school_report_cards for select to authenticated
using (public.has_tenant_permission(tenant_id,'school.manage') or public.has_tenant_permission(tenant_id,'rec.grade'));
create policy school_report_cards_write on public.school_report_cards for all to authenticated
using (public.has_tenant_permission(tenant_id,'school.manage'))
with check (public.has_tenant_permission(tenant_id,'school.manage'));

create or replace function public.school_guard_exam_validation()
returns trigger language plpgsql security invoker set search_path=public as $$
begin
  if new.status in ('validated','published') and not public.has_tenant_permission(new.tenant_id,'school.manage') then
    raise exception 'exam_validation_requires_school_admin';
  end if;
  return new;
end $$;
drop trigger if exists school_exam_validation_guard on public.school_exams;
create trigger school_exam_validation_guard before insert or update on public.school_exams
for each row execute function public.school_guard_exam_validation();

create or replace function public.school_guard_report_publication()
returns trigger language plpgsql security invoker set search_path=public as $$
begin
  if new.status='published' and not public.has_tenant_permission(new.tenant_id,'school.manage') then
    raise exception 'report_publication_requires_school_admin';
  end if;
  return new;
end $$;
drop trigger if exists school_report_publication_guard on public.school_report_cards;
create trigger school_report_publication_guard before insert or update on public.school_report_cards
for each row execute function public.school_guard_report_publication();

create or replace function public.school_library_stock_guard()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_available integer;
begin
  if tg_op='INSERT' then
    select available_copies into v_available from public.school_library_books
      where id=new.book_id and tenant_id=new.tenant_id for update;
    if v_available is null or v_available < 1 then raise exception 'library_book_unavailable'; end if;
    update public.school_library_books set available_copies=available_copies-1
      where id=new.book_id and tenant_id=new.tenant_id;
    return new;
  elsif tg_op='UPDATE' then
    if old.status <> 'returned' and new.status='returned' then
      update public.school_library_books set available_copies=least(total_copies,available_copies+1)
        where id=old.book_id and tenant_id=old.tenant_id;
      new.returned_at:=coalesce(new.returned_at,current_date);
    end if;
    return new;
  end if;
  return new;
end $$;
drop trigger if exists school_library_stock_guard on public.school_library_loans;
create trigger school_library_stock_guard before insert or update of status on public.school_library_loans
for each row execute function public.school_library_stock_guard();


-- Invoice reminder idempotency: one guardian receives at most one reminder per invoice every 7 days.
create table if not exists public.school_invoice_reminders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  invoice_id uuid not null references public.school_invoices(id) on delete cascade,
  guardian_id uuid references public.school_guardians(id) on delete set null,
  recipient_email text not null,
  last_sent_at timestamptz not null default now(),
  reminder_count integer not null default 1,
  unique (tenant_id,invoice_id,recipient_email)
);
alter table public.school_invoice_reminders enable row level security;
create policy school_invoice_reminders_access on public.school_invoice_reminders for all to authenticated
using (public.has_tenant_permission(tenant_id,'school.manage') or public.has_tenant_permission(tenant_id,'billing.manage'))
with check (public.has_tenant_permission(tenant_id,'school.manage') or public.has_tenant_permission(tenant_id,'billing.manage'));
grant select,insert,update,delete on public.school_invoice_reminders to authenticated;

-- Academic and billing administrators may both manage school invoices and payments.
drop policy if exists school_invoices_tenant_access on public.school_invoices;
create policy school_invoices_tenant_access on public.school_invoices for all to authenticated
using (public.has_tenant_permission(tenant_id,'school.manage') or public.has_tenant_permission(tenant_id,'billing.manage'))
with check (public.has_tenant_permission(tenant_id,'school.manage') or public.has_tenant_permission(tenant_id,'billing.manage'));
drop policy if exists school_invoice_lines_tenant_access on public.school_invoice_lines;
create policy school_invoice_lines_tenant_access on public.school_invoice_lines for all to authenticated
using (public.has_tenant_permission(tenant_id,'school.manage') or public.has_tenant_permission(tenant_id,'billing.manage'))
with check (public.has_tenant_permission(tenant_id,'school.manage') or public.has_tenant_permission(tenant_id,'billing.manage'));
drop policy if exists school_payments_tenant_access on public.school_payments;
create policy school_payments_tenant_access on public.school_payments for all to authenticated
using (public.has_tenant_permission(tenant_id,'school.manage') or public.has_tenant_permission(tenant_id,'billing.manage'))
with check (public.has_tenant_permission(tenant_id,'school.manage') or public.has_tenant_permission(tenant_id,'billing.manage'));

create index if not exists school_invoice_reminders_due_idx on public.school_invoice_reminders(tenant_id,last_sent_at);

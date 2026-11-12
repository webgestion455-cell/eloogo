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
      round(sum(score20*assessments)/nullif(sum(assessments),0),3) as average, sum(assessments)::integer as assessments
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

-- Keep student matricules unique within each school, including IDs created by older workflows.
create unique index if not exists records_school_matricule_unique
on public.records(tenant_id,lower(data->>'matricule'))
where kind='student' and nullif(trim(data->>'matricule'),'') is not null;

create or replace function public.school_next_matricule(p_tenant uuid)
returns text
language plpgsql
security invoker
set search_path=public
as $$
declare v_year integer := extract(year from current_date)::integer; v_next bigint; v_prefix text;
begin
  if not public.has_tenant_permission(p_tenant,'school.manage') then raise exception 'forbidden'; end if;
  v_prefix := 'ELG-' || v_year::text || '-';
  insert into public.school_matricule_counters(tenant_id,academic_year,last_value)
  values(
    p_tenant,v_year,
    coalesce((
      select max(substring(r.data->>'matricule' from length(v_prefix)+1)::bigint)
      from public.records r
      where r.tenant_id=p_tenant and r.kind='student'
        and r.data->>'matricule' ~ ('^ELG-'||v_year::text||'-[0-9]+$')
    ),0)+1
  )
  on conflict (tenant_id,academic_year) do update
    set last_value=greatest(public.school_matricule_counters.last_value+1,excluded.last_value)
  returning last_value into v_next;
  return v_prefix || lpad(v_next::text,5,'0');
end $$;
grant execute on function public.school_next_matricule(uuid) to authenticated;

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
  select id,name,slug,status,sector,currency into v_tenant from public.tenants where slug=lower(trim(p_slug));
  if v_tenant.id is null or v_tenant.sector <> 'school' or v_tenant.status <> 'active' then perform pg_sleep(0.5); return null; end if;
  select * into v_guardian from public.school_guardians
    where tenant_id=v_tenant.id and lower(email)=lower(trim(p_email)) for update;
  if not found or v_guardian.portal_code_hash is null or v_guardian.portal_code_updated_at is null
    or v_guardian.portal_code_updated_at < now()-interval '90 days' then
    perform pg_sleep(0.5); return null;
  end if;
  if v_guardian.portal_window_started_at is not null and v_guardian.portal_window_started_at > now()-interval '15 minutes'
    and v_guardian.portal_attempts >= 10 then perform pg_sleep(0.5); return null; end if;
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
        'id',s.id,'name',s.title,'matricule',s.data->>'matricule','class',c.title,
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

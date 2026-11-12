-- Universal student onboarding: matricule and secure portal code are generated even
-- when a student is created through the existing generic school backoffice.
create table if not exists public.school_student_access_outbox (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  student_id uuid not null references public.records(id) on delete cascade,
  recipient_email text not null,
  recipient_name text not null,
  school_name text not null,
  school_slug text not null,
  student_name text not null,
  matricule text not null,
  student_portal_code text,
  family_code text not null,
  status text not null default 'pending' check (status in ('pending','sent','failed')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
alter table public.school_student_access_outbox enable row level security;
revoke all on table public.school_student_access_outbox from public,anon,authenticated;
grant select,insert,update,delete on table public.school_student_access_outbox to service_role;
create index if not exists school_student_access_outbox_pending_idx
  on public.school_student_access_outbox(status,next_attempt_at,created_at)
  where status='pending';

-- Student creation is permitted to school managers and staff who already hold rec.student.
create or replace function public.school_next_matricule(p_tenant uuid)
returns text
language plpgsql
security definer
set search_path=public
as $$
declare v_year integer := extract(year from current_date)::integer; v_next bigint; v_prefix text;
begin
  if not (
    public.has_tenant_permission(p_tenant,'school.manage')
    or public.has_tenant_permission(p_tenant,'rec.student')
    or coalesce(auth.role(),'')='service_role'
  ) then raise exception 'forbidden'; end if;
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

create or replace function public.school_prepare_student_onboarding()
returns trigger
language plpgsql
security definer
set search_path=public,extensions
as $$
declare v_code text; v_email text;
begin
  if new.kind <> 'student' then return new; end if;
  if not (
    public.has_tenant_permission(new.tenant_id,'school.manage')
    or public.has_tenant_permission(new.tenant_id,'rec.student')
    or coalesce(auth.role(),'')='service_role'
  ) then raise exception 'forbidden'; end if;

  new.data := coalesce(new.data,'{}'::jsonb);
  if nullif(trim(new.data->>'matricule'),'') is null then
    new.data := jsonb_set(new.data,'{matricule}',to_jsonb(public.school_next_matricule(new.tenant_id)),true);
  end if;
  v_email := lower(trim(coalesce(new.data->>'parent_email','')));
  v_code := trim(coalesce(new.data->>'portal_code',''));

  if tg_op='INSERT' then
    if v_code='' then v_code:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)); end if;
    new.data:=jsonb_set(new.data,'{portal_code}',to_jsonb(v_code),true);
    new.data:=jsonb_set(new.data,'{_pending_student_portal_code}',to_jsonb(v_code),true);
  elsif tg_op='UPDATE' and lower(trim(coalesce(old.data->>'parent_email',''))) is distinct from v_email and v_email<>'' then
    if v_code='' or v_code ~ '^\\$2[aby]\\$[0-9]{2}\\$' then
      v_code:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
      new.data:=jsonb_set(new.data,'{portal_code}',to_jsonb(v_code),true);
    end if;
    new.data:=jsonb_set(new.data,'{_pending_student_portal_code}',to_jsonb(v_code),true);
  end if;
  return new;
end $$;
revoke all on function public.school_prepare_student_onboarding() from public,anon,authenticated;

create or replace function public.school_queue_student_family_access()
returns trigger
language plpgsql
security definer
set search_path=public,extensions
as $$
declare
  v_email text;
  v_name text;
  v_family_code text;
  v_student_code text;
  v_guardian uuid;
  v_school record;
  v_old_email text;
  v_old_guardian uuid;
begin
  if new.kind <> 'student' then return new; end if;
  v_email:=lower(trim(coalesce(new.data->>'parent_email','')));
  v_old_email:=case when tg_op='UPDATE' then lower(trim(coalesce(old.data->>'parent_email',''))) else '' end;

  if coalesce(new.data->>'family_portal_managed','false')='true' then
    update public.records set data=data-'_pending_student_portal_code'-'family_portal_managed' where id=new.id;
    return new;
  end if;

  if tg_op='UPDATE' and v_old_email=v_email and nullif(new.data->>'_pending_student_portal_code','') is null then
    return new;
  end if;

  if v_old_email<>'' and v_old_email is distinct from v_email then
    select id into v_old_guardian from public.school_guardians
      where tenant_id=new.tenant_id and lower(email)=v_old_email;
    if v_old_guardian is not null then
      update public.school_student_guardians set receives_billing=false,receives_academic=false
        where tenant_id=new.tenant_id and student_id=new.id and guardian_id=v_old_guardian;
    end if;
  end if;

  if v_email like '%@%.' || '%' then
    v_name:=coalesce(nullif(trim(new.data->>'parent'),''),'Responsable légal');
    v_family_code:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
    v_student_code:=nullif(new.data->>'_pending_student_portal_code','');
    select name,slug into v_school from public.tenants where id=new.tenant_id;
    insert into public.school_guardians(tenant_id,full_name,email,phone,relationship)
      values(new.tenant_id,v_name,v_email,nullif(trim(new.data->>'phone'),''),'Responsable légal')
      on conflict do nothing;
    select id into v_guardian from public.school_guardians
      where tenant_id=new.tenant_id and lower(email)=v_email for update;
    update public.school_guardians set
      full_name=v_name,
      portal_code_hash=extensions.crypt(v_family_code,extensions.gen_salt('bf',12)),
      portal_attempts=0,portal_window_started_at=now(),portal_code_updated_at=now()
      where id=v_guardian;
    insert into public.school_student_guardians(tenant_id,student_id,guardian_id,relationship,is_primary)
      values(new.tenant_id,new.id,v_guardian,'Responsable légal',true)
      on conflict(tenant_id,student_id,guardian_id) do update
        set receives_billing=true,receives_academic=true,is_primary=true;
    insert into public.school_student_access_outbox(
      tenant_id,student_id,recipient_email,recipient_name,school_name,school_slug,student_name,matricule,
      student_portal_code,family_code
    ) values(
      new.tenant_id,new.id,v_email,v_name,coalesce(v_school.name,'Établissement'),coalesce(v_school.slug,''),
      new.title,coalesce(new.data->>'matricule',''),v_student_code,v_family_code
    );
  end if;

  update public.records set data=data-'_pending_student_portal_code'-'family_portal_managed' where id=new.id;
  return new;
end $$;
revoke all on function public.school_queue_student_family_access() from public,anon,authenticated;

drop trigger if exists a_school_prepare_student_onboarding on public.records;
create trigger a_school_prepare_student_onboarding before insert or update of kind,data,tenant_id on public.records
for each row execute function public.school_prepare_student_onboarding();

drop trigger if exists school_queue_student_family_access on public.records;
create trigger school_queue_student_family_access after insert or update of kind,data,tenant_id on public.records
for each row execute function public.school_queue_student_family_access();

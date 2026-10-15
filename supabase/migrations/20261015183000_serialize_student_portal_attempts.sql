-- Applied to the connected ElooGo Supabase project on 2026-10-15.
-- Serialize failed student portal authentication attempts to avoid concurrent
-- requests racing the per-student lockout counter. Require active school tenants.
create or replace function public.get_student_portal(p_slug text, p_matricule text, p_code text)
returns jsonb language plpgsql security definer set search_path = public
as $function$
declare t record; s record; v_attempts integer; v_window_started_at timestamptz;
begin
 if p_slug is null or length(trim(coalesce(p_matricule,''))) not between 1 and 60
    or length(trim(coalesce(p_code,''))) not between 4 and 40 then return null; end if;
 select id,name,status,sector,settings into t from public.tenants where slug=lower(trim(p_slug));
 if t.id is null or t.sector <> 'school' or t.status <> 'active' then perform pg_sleep(0.6); return null; end if;
 select id,title,data into s from public.records where tenant_id=t.id and kind='student'
   and lower(trim(data->>'matricule'))=lower(trim(p_matricule)) limit 1;
 if s.id is null then perform pg_sleep(0.6); return null; end if;
 perform pg_advisory_xact_lock(hashtextextended(t.id::text || ':student-portal:' || s.id::text,0));
 select attempts,window_started_at into v_attempts,v_window_started_at from public.student_portal_attempts
   where tenant_id=t.id and student_id=s.id;
 if v_window_started_at >= now()-interval '15 minutes' and coalesce(v_attempts,0)>=10 then perform pg_sleep(0.6); return null; end if;
 if coalesce(s.data->>'portal_code','')='' or coalesce(extensions.crypt(trim(p_code),s.data->>'portal_code'),'') <> s.data->>'portal_code' then
  insert into public.student_portal_attempts(tenant_id,student_id,attempts,window_started_at) values(t.id,s.id,1,now())
  on conflict(tenant_id,student_id) do update set
   attempts=case when student_portal_attempts.window_started_at < now()-interval '15 minutes' then 1 else student_portal_attempts.attempts+1 end,
   window_started_at=case when student_portal_attempts.window_started_at < now()-interval '15 minutes' then now() else student_portal_attempts.window_started_at end;
  perform pg_sleep(0.6); return null;
 end if;
 insert into public.student_portal_attempts(tenant_id,student_id,attempts,window_started_at) values(t.id,s.id,0,now())
 on conflict(tenant_id,student_id) do update set attempts=0,window_started_at=now();
 return jsonb_build_object(
  'school',t.name,'currency',coalesce(nullif(t.settings->>'currency',''),'XOF'),
  'student',jsonb_build_object('name',s.title,'matricule',s.data->>'matricule','class',(select r.title from public.records r where r.id::text=s.data->>'class' and r.tenant_id=t.id limit 1)),
  'grades',coalesce((select jsonb_agg(jsonb_build_object('subject',r.data->>'subject','score',r.data->>'score','coef',coalesce(nullif(r.data->>'coef',''),'1'),'term',r.data->>'term') order by r.data->>'term',r.data->>'subject') from public.records r where r.tenant_id=t.id and r.kind='grade' and (r.title=s.id::text or r.data->>'title'=s.id::text)),'[]'::jsonb),
  'fees',coalesce((select jsonb_agg(jsonb_build_object('term',r.data->>'term','amount',r.amount,'status',r.status,'date',r.created_at,'method',r.data->>'method','receipt_no',r.data->>'receipt_no','charge_id',r.data->>'charge_id') order by r.created_at desc) from public.records r where r.tenant_id=t.id and r.kind='fee' and (r.title=s.id::text or r.data->>'title'=s.id::text)),'[]'::jsonb),
  'charges',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'term',r.data->>'term','amount_due',r.amount,'status',r.status,'due_date',r.starts_at,'notes',r.data->>'notes') order by r.starts_at asc nulls last,r.created_at desc) from public.records r where r.tenant_id=t.id and r.kind='tuition_charge' and (r.title=s.id::text or r.data->>'title'=s.id::text)),'[]'::jsonb)
 );
end
$function$;
revoke all on function public.get_student_portal(text,text,text) from public;
grant execute on function public.get_student_portal(text,text,text) to anon,authenticated;

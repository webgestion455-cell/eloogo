create or replace function public.resolve_fraud_assessment(
  p_assessment_id uuid,
  p_actor_id uuid,
  p_aal text,
  p_decision text,
  p_reason text,
  p_event_id text,
  p_occurred_at timestamptz,
  p_policy_code text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_assessment public.fraud_assessments%rowtype;
begin
  if p_actor_id is null or p_aal <> 'aal2' then
    raise exception 'fraud_review_aal2_required' using errcode = '42501';
  end if;

  if p_decision not in ('approved', 'blocked')
     or length(trim(coalesce(p_reason, ''))) < 8
     or length(p_reason) > 1000 then
    raise exception 'fraud_review_input_invalid' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.user_roles ur
    where ur.user_id = p_actor_id and ur.role = 'admin'
  ) or not exists (
    select 1 from public.platform_staff ps
    where ps.user_id = p_actor_id and ps.active is true
  ) then
    raise exception 'fraud_review_admin_required' using errcode = '42501';
  end if;

  update public.fraud_assessments
  set decision = p_decision,
      reviewed_by = p_actor_id,
      reviewed_at = p_occurred_at,
      review_reason = trim(p_reason),
      updated_at = p_occurred_at
  where id = p_assessment_id
    and decision = 'review_required'
  returning * into v_assessment;

  if not found then
    raise exception 'fraud_assessment_already_resolved' using errcode = 'P0002';
  end if;

  insert into public.secure_core_audit_events (
    event_id, actor_id, tenant_id, action, target_type, target_id,
    occurred_at, outcome, policy_code
  ) values (
    p_event_id, p_actor_id::text, 'platform', 'fraud.assessment.reviewed',
    'fraud_assessment', p_assessment_id::text, p_occurred_at, 'success', p_policy_code
  );

  return jsonb_build_object(
    'id', v_assessment.id,
    'decision', v_assessment.decision,
    'risk_score', v_assessment.risk_score
  );
end;
$$;

revoke all on function public.resolve_fraud_assessment(uuid, uuid, text, text, text, text, timestamptz, text)
  from public, anon, authenticated;
grant execute on function public.resolve_fraud_assessment(uuid, uuid, text, text, text, text, timestamptz, text)
  to service_role;

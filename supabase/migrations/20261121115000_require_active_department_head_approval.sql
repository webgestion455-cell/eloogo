-- A department head may approve a workflow item only while they remain an
-- active platform staff member assigned to that department. A stale head_user_id
-- must not preserve approval authority after staff deactivation or transfer.
create or replace function public.platform_approve_work_item(
  p_work_item uuid,
  p_approve boolean,
  p_note text default ''
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  v public.platform_work_items%rowtype;
  v_head uuid;
  v_is_admin boolean;
  v_head_is_active boolean;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode='42501';
  end if;
  if p_approve is null then
    raise exception 'invalid_approval_decision' using errcode='22023';
  end if;

  select * into v
    from public.platform_work_items
   where id = p_work_item
   for update;

  if not found or v.status <> 'awaiting_approval' or not v.approval_required then
    raise exception 'approval_not_pending' using errcode='22023';
  end if;

  select d.head_user_id
    into v_head
    from public.platform_departments d
   where d.code = v.current_department;

  v_is_admin := public.has_role(auth.uid(), 'admin');

  select exists (
    select 1
      from public.platform_staff s
     where s.user_id = v_head
       and s.active = true
       and v.current_department = any(s.departments)
  ) into v_head_is_active;

  if not (v_is_admin or (v_head = auth.uid() and v_head_is_active)) then
    raise exception 'department_head_or_admin_required' using errcode='42501';
  end if;

  if not v_is_admin and (auth.uid() = v.created_by or auth.uid() = v.assigned_to) then
    raise exception 'self_approval_not_allowed' using errcode='42501';
  end if;

  if not p_approve and char_length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'rejection_reason_required' using errcode='22023';
  end if;

  update public.platform_work_items
     set status = case when p_approve then 'resolved' else 'in_progress' end,
         approved_by = case when p_approve then auth.uid() else null end,
         resolved_at = case when p_approve then now() else null end,
         updated_at = now()
   where id = p_work_item;

  insert into public.platform_workflow_events(
    work_item_id, actor_id, event_type, from_department, to_department, note
  )
  values (
    p_work_item,
    auth.uid(),
    case when p_approve then 'approved' else 'rejected' end,
    v.current_department,
    v.current_department,
    left(coalesce(p_note, ''), 2000)
  );

  return true;
end;
$function$;

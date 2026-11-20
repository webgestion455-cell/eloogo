-- Semi-automatic pricing stores proposed changes separately until an authorized tenant manager approves them.
alter table public.delivery_profiles
  add column if not exists pending_pricing_config jsonb;

create or replace function public.approve_smart_delivery_pricing(p_tenant_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pending jsonb;
begin
  if auth.uid() is null or not public.has_tenant_permission(p_tenant_id, 'delivery.manage') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select pending_pricing_config into v_pending
    from public.delivery_profiles where tenant_id=p_tenant_id for update;
  if v_pending is null then
    raise exception 'no_pending_delivery_pricing';
  end if;
  update public.delivery_profiles
     set pricing_config=v_pending,
         pending_pricing_config=null,
         updated_at=now()
   where tenant_id=p_tenant_id;
  insert into public.delivery_audit_events(tenant_id,actor_id,event_type,before_state,after_state,source)
  values (p_tenant_id,auth.uid(),'delivery.pricing.approved',null,v_pending,'tenant');
  return true;
end;
$$;
revoke all on function public.approve_smart_delivery_pricing(uuid) from public, anon;
grant execute on function public.approve_smart_delivery_pricing(uuid) to authenticated;

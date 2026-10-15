-- Driver workflow: cash-on-delivery confirmation and delivery history.
create or replace function public.my_driver_orders()
returns setof public.orders
language sql
stable
security definer
set search_path = public
as $function$
  select o.*
  from public.orders o
  join public.drivers d on d.id = o.driver_id
  where d.user_id = auth.uid()
    and o.status in ('ready', 'out_for_delivery', 'delivered')
  order by
    case when o.status in ('ready', 'out_for_delivery') then 0 else 1 end,
    case when o.status = 'delivered' then o.updated_at end desc nulls last,
    o.created_at desc
  limit 250
$function$;

create or replace function public.driver_confirm_cash_payment(p_order uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_order public.orders%rowtype;
  v_driver_user uuid;
begin
  select o, d.user_id
    into v_order, v_driver_user
    from public.orders o
    join public.drivers d on d.id = o.driver_id
   where o.id = p_order
   for update of o;

  if not found then raise exception 'not_found'; end if;
  if v_driver_user is distinct from auth.uid()
     and not public.has_tenant_permission(v_order.tenant_id, 'delivery.manage') then
    raise exception 'forbidden';
  end if;
  if v_order.type <> 'delivery' then raise exception 'not_delivery_order'; end if;
  if lower(coalesce(v_order.payment_method, '')) not in ('cash', 'espèces', 'especes') then
    raise exception 'cash_payment_only';
  end if;
  if v_order.status not in ('out_for_delivery', 'delivered') then raise exception 'invalid_transition'; end if;
  if v_order.payment_status = 'paid' then
    return jsonb_build_object('ok', true, 'already_paid', true);
  end if;
  if v_order.payment_status not in ('unpaid', 'pending', 'failed', 'cancelled') then
    raise exception 'payment_state_not_confirmable';
  end if;

  update public.orders
     set payment_status = 'paid',
         payment_mode = 'cash_on_delivery',
         payment_reference = coalesce(nullif(payment_reference, ''), 'cash-collected-by-driver'),
         updated_at = now()
   where id = p_order;

  return jsonb_build_object('ok', true, 'already_paid', false);
end;
$function$;

revoke all on function public.driver_confirm_cash_payment(uuid) from public;
grant execute on function public.driver_confirm_cash_payment(uuid) to authenticated;

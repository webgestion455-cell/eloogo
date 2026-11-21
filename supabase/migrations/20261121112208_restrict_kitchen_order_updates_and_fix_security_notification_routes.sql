-- Restrict kitchen-role updates to the two status transitions exposed by the kitchen screen.
-- Kitchen users may read orders and advance preparation status, but cannot edit customer,
-- delivery, pricing, payment, assignment, or order-content fields through the REST API.
create or replace function public.guard_kitchen_order_update()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null
     or not public.has_tenant_permission(old.tenant_id, 'kitchen.view')
     or public.has_tenant_permission(old.tenant_id, 'orders.manage') then
    return new;
  end if;

  if (to_jsonb(new) - array['status', 'updated_at']::text[])
       is distinct from
     (to_jsonb(old) - array['status', 'updated_at']::text[]) then
    raise exception 'kitchen_order_update_scope_violation'
      using errcode = '42501';
  end if;

  if new.status is distinct from old.status
     and not (
       (old.status = 'received' and new.status = 'preparing')
       or (old.status = 'preparing' and new.status = 'ready')
     ) then
    raise exception 'kitchen_order_status_transition_not_allowed'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists guard_kitchen_order_update on public.orders;
create trigger guard_kitchen_order_update
before update on public.orders
for each row execute function public.guard_kitchen_order_update();

-- Security-case notifications must not point to /support, which is not a tenant route.
-- Owners/admins can open Settings and submit the requested security review; other members
-- are sent to their own notification history, which is scoped by RLS to their account.
create or replace function public.route_tenant_security_notifications()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_slug text;
  v_owner_id uuid;
  v_is_owner boolean := false;
begin
  if coalesce(new.event_key, '') not in (
    'security.outbound_phishing_blocked',
    'security.inbound_phishing_detected'
  ) then
    return new;
  end if;

  select t.slug, t.created_by
    into v_slug, v_owner_id
    from public.tenants t
   where t.id = new.tenant_id;

  if v_slug is null then
    return new;
  end if;

  v_is_owner := new.user_id = v_owner_id
    or exists (
      select 1
        from public.tenant_members m
       where m.tenant_id = new.tenant_id
         and m.user_id = new.user_id
         and m.role in ('owner', 'admin')
    );

  new.action_url := '/app/' || v_slug ||
    case when v_is_owner then '/settings' else '/notifications' end;
  return new;
end;
$$;

drop trigger if exists notifications_security_destination_before_insert on public.notifications;
create trigger notifications_security_destination_before_insert
before insert on public.notifications
for each row execute function public.route_tenant_security_notifications();

update public.notifications n
   set action_url = '/app/' || t.slug ||
     case
       when n.user_id = t.created_by
         or exists (
           select 1 from public.tenant_members m
            where m.tenant_id = n.tenant_id
              and m.user_id = n.user_id
              and m.role in ('owner', 'admin')
         )
       then '/settings'
       else '/notifications'
     end
  from public.tenants t
 where t.id = n.tenant_id
   and n.event_key in (
     'security.outbound_phishing_blocked',
     'security.inbound_phishing_detected'
   )
   and n.action_url like '/app/%/support';

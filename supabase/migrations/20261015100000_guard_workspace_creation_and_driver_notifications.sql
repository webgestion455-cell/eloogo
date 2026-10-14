-- Prevent existing workspace members from creating arbitrary new tenant spaces.
create or replace function public.guard_tenant_creation_membership()
returns trigger language plpgsql security definer set search_path = public
as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then return new; end if;
  if new.created_by is distinct from v_user then
    raise exception 'tenant_creation_forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.tenant_members tm where tm.user_id = v_user)
     and not coalesce(public.has_role(v_user, 'admin'), false) then
    raise exception 'tenant_creation_restricted' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists guard_tenant_creation_membership on public.tenants;
create trigger guard_tenant_creation_membership before insert on public.tenants
for each row execute function public.guard_tenant_creation_membership();
revoke all on function public.guard_tenant_creation_membership() from public, anon, authenticated;

-- Delivery assignment notification should open the driver's own queue.
create or replace function public.notify_order_activity()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_slug text;
  v_actor uuid := auth.uid();
  v_event text;
  v_title text;
  v_body text;
  v_customer_email text;
  v_customer_name text;
  v_customer_notify boolean := false;
  v_paid_changed boolean := false;
  v_assignment_changed boolean := false;
  v_status_changed boolean := false;
  v_driver_user_id uuid;
begin
  select slug into v_slug from public.tenants where id = NEW.tenant_id;
  if v_slug is null then return NEW; end if;

  if TG_OP = 'INSERT' then
    v_event := 'order.created';
    v_title := 'Nouvelle commande reçue';
    v_body := 'Commande #' || NEW.number || ' · ' || coalesce(NEW.customer_name, 'Client')
      || ' · ' || to_char(coalesce(NEW.total, 0), 'FM999G999G990D00');
    v_customer_notify := true;
    v_assignment_changed := NEW.driver_id is not null;
  elsif NEW.driver_id is distinct from OLD.driver_id then
    v_assignment_changed := true;
    v_event := case when NEW.driver_id is null then 'delivery.unassigned' else 'delivery.assigned' end;
    v_title := case when NEW.driver_id is null then 'Livraison réattribuée' else 'Livraison assignée' end;
    v_body := 'Commande #' || NEW.number || ' · ' || coalesce(NEW.customer_name, 'Client');
  elsif NEW.status is distinct from OLD.status then
    v_status_changed := true;
    v_event := 'order.status.' || coalesce(NEW.status, 'updated');
    v_title := 'Commande #' || NEW.number || ' : ' || replace(coalesce(NEW.status, 'updated'), '_', ' ');
    v_body := coalesce(NEW.customer_name, 'Client') || ' · le statut de la commande a changé';
    v_customer_notify := true;
  elsif NEW.payment_status is distinct from OLD.payment_status then
    v_event := 'order.payment.' || coalesce(NEW.payment_status, 'updated');
    v_title := 'Paiement de la commande #' || NEW.number;
    v_body := 'Statut du paiement : ' || coalesce(NEW.payment_status, 'mis à jour');
    v_paid_changed := (NEW.payment_status = 'paid');
    v_customer_notify := v_paid_changed;
  else
    return NEW;
  end if;

  perform public.enqueue_tenant_notification(
    NEW.tenant_id, v_actor, v_event, v_title, v_body, '/app/' || v_slug || '/orders'
  );

  -- Explicit delivery assignment/status notifications go only to the assigned driver account.
  if NEW.driver_id is not null and (v_assignment_changed or v_status_changed) then
    select d.user_id into v_driver_user_id
      from public.drivers d
     where d.id = NEW.driver_id and d.tenant_id = NEW.tenant_id and d.active = true;

    if v_driver_user_id is not null and v_driver_user_id is distinct from v_actor
       and exists (
         select 1 from public.tenant_members tm
          where tm.tenant_id = NEW.tenant_id and tm.user_id = v_driver_user_id
       ) then
      insert into public.notifications(tenant_id, user_id, event_key, title, body, action_url, entity_type, entity_id)
      values (
        NEW.tenant_id, v_driver_user_id,
        case when v_assignment_changed then 'delivery.assigned' else 'delivery.order_status' end,
        case when v_assignment_changed then 'Une livraison vous a été assignée' else 'Mise à jour de votre livraison' end,
        'Commande #' || NEW.number || ' · ' || replace(coalesce(NEW.status, 'en cours'), '_', ' '),
        '/app/' || v_slug || '/driver', 'order', NEW.id
      );
    end if;
  end if;

  if v_customer_notify then
    select email, name into v_customer_email, v_customer_name
      from public.customers
     where id = NEW.customer_id and tenant_id = NEW.tenant_id;

    if coalesce(v_customer_email, '') ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$' then
      insert into public.notifications(
        tenant_id, user_id, recipient_email, recipient_name, event_key, title, body, action_url, entity_type, entity_id
      )
      values (
        NEW.tenant_id, null, left(v_customer_email, 320), left(v_customer_name, 120), 'customer.' || v_event,
        case when TG_OP = 'INSERT' then 'Votre commande a bien été reçue'
             when v_paid_changed then 'Paiement confirmé'
             else 'Mise à jour de votre commande' end,
        case when TG_OP = 'INSERT' then 'Votre commande #' || NEW.number || ' auprès de ' || (select name from public.tenants where id = NEW.tenant_id) || ' a bien été enregistrée.'
             when v_paid_changed then 'Le paiement de votre commande #' || NEW.number || ' a été confirmé.'
             else 'Le statut de votre commande #' || NEW.number || ' est désormais : ' || replace(coalesce(NEW.status, 'mis à jour'), '_', ' ') || '.' end,
        '/track/' || NEW.tracking_token, 'order', NEW.id
      );
    end if;
  end if;

  return NEW;
end;
$$;

-- Notification routing, tenant isolation and durable customer order tracking.
-- The browser permission prompt must remain user-initiated; defaults are enabled, but browsers do not permit silent push enrollment.

alter table public.notifications
  add column if not exists entity_type text,
  add column if not exists entity_id uuid,
  add column if not exists email_attempts integer not null default 0,
  add column if not exists push_attempts integer not null default 0,
  add column if not exists last_dispatch_at timestamptz;

alter table public.notifications
  drop constraint if exists notifications_action_url_check;
alter table public.notifications
  add constraint notifications_action_url_check check (
    action_url ~ '^/app/[a-z0-9-]+(/[a-z0-9_-]+)*$'
    or action_url ~ '^/s/[a-z0-9-]+$'
    or action_url ~ '^/track/[a-f0-9]{32}$'
  );

-- Customer web-push is scoped to a single order. The tracking token is checked server-side
-- before a subscription is stored; browser clients never receive table access.
create table if not exists public.order_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  endpoint text not null check (endpoint like 'https://%'),
  subscription jsonb not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  constraint order_push_subscription_unique unique(order_id, endpoint)
);
create index if not exists order_push_subscriptions_order_idx
  on public.order_push_subscriptions(order_id, tenant_id);
alter table public.order_push_subscriptions enable row level security;
revoke all on public.order_push_subscriptions from public, anon, authenticated;
grant all on public.order_push_subscriptions to service_role;

-- A user can see their own notification only while still belonging to the tenant.
drop policy if exists notifications_read_self on public.notifications;
create policy notifications_read_self on public.notifications
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.tenant_members tm
      where tm.tenant_id = notifications.tenant_id
        and tm.user_id = (select auth.uid())
    )
  );

-- Route each event to members who can actually operate the corresponding module.
-- Owners and sector administrators receive operational alerts; restricted roles are matched
-- to the permissions already used by the back-office navigation and RLS.
create or replace function public.enqueue_tenant_notification(
  p_tenant_id uuid,
  p_actor uuid,
  p_event_key text,
  p_title text,
  p_body text,
  p_action_url text
) returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_sector text;
  v_slug text;
  v_kind text;
  v_permission text;
  m record;
begin
  if p_tenant_id is null then return; end if;
  select sector, slug into v_sector, v_slug
    from public.tenants where id = p_tenant_id and status = 'active';
  if not found then return; end if;

  v_kind := split_part(p_event_key, '.', 2);
  v_permission := null;

  if p_event_key like 'record.%' then
    v_permission := 'rec.' || v_kind;
  elsif p_event_key like 'order.created' or p_event_key like 'order.status.%' then
    v_permission := 'orders.view';
  elsif p_event_key like 'order.payment.%' then
    v_permission := 'rec.payment';
  elsif p_event_key like 'reservation.%' then
    v_permission := case v_sector
      when 'hotel' then 'rec.booking'
      when 'clinic' then 'rec.appointment'
      else 'rec.reservation'
    end;
  elsif p_event_key like 'delivery.%' then
    v_permission := 'delivery.view';
  end if;

  for m in
    select tm.user_id, tm.role
      from public.tenant_members tm
      left join public.notification_preferences np
        on np.user_id = tm.user_id and np.tenant_id = tm.tenant_id
     where tm.tenant_id = p_tenant_id
       and (p_actor is null or tm.user_id <> p_actor)
       and coalesce(np.in_app_enabled, true)
       -- Drivers receive order alerts only through the explicit assignment path below.
       and not (v_sector = 'restaurant' and tm.role = 'driver' and p_event_key like 'order.%')
       and (
         tm.role in ('owner', 'admin', 'manager', 'director')
         or exists (
           select 1 from public.role_permissions rp
            where rp.sector = v_sector
              and rp.role = tm.role
              and (
                rp.permission = v_permission
                or (
                  p_event_key in ('order.created') or p_event_key like 'order.status.%'
                ) and rp.permission in ('orders.view', 'orders.manage', 'kitchen.view')
                or p_event_key like 'order.payment.%' and rp.permission in ('orders.view', 'orders.manage', 'rec.payment')
                or p_event_key like 'reservation.%' and rp.permission in ('rec.booking', 'rec.appointment', 'rec.reservation')
              )
         )
       )
  loop
    insert into public.notifications(tenant_id, user_id, event_key, title, body, action_url)
    values (
      p_tenant_id, m.user_id, left(p_event_key, 120),
      left(p_title, 140), left(p_body, 400),
      case
        when p_action_url ~ '^/app/[a-z0-9-]+(/[a-z0-9_-]+)*$' then p_action_url
        else '/app/' || v_slug
      end
    );
  end loop;
end;
$$;
revoke all on function public.enqueue_tenant_notification(uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.enqueue_tenant_notification(uuid,uuid,text,text,text,text) to service_role;

-- Rework order alerts: operational staff receive order alerts according to permissions;
-- the assigned driver alone receives delivery alerts; customers always get their durable tracking link.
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
        '/app/' || v_slug || '/orders', 'order', NEW.id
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
drop trigger if exists notifications_for_order_activity on public.orders;
create trigger notifications_for_order_activity
  after insert or update of driver_id, status, payment_status on public.orders
  for each row execute function public.notify_order_activity();

-- Index the unprocessed email queue for health checks and bounded retries/manual replay.
create index if not exists notifications_email_pending_idx
  on public.notifications(created_at)
  where recipient_email is not null and email_sent_at is null;

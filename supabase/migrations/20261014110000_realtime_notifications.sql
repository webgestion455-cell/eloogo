-- ElooGo cross-sector notification inbox, realtime delivery, email and web push.
create extension if not exists pg_net with schema extensions;

create table if not exists public.notification_system_config (
  id boolean primary key default true check (id),
  dispatch_token text not null default encode(gen_random_bytes(32), 'hex'),
  vapid_public_key text,
  vapid_private_key text,
  updated_at timestamptz not null default now()
);
insert into public.notification_system_config (id) values (true) on conflict (id) do nothing;
alter table public.notification_system_config enable row level security;
revoke all on public.notification_system_config from anon, authenticated;
grant all on public.notification_system_config to service_role;

create table if not exists public.notification_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  email_enabled boolean not null default true,
  push_enabled boolean not null default true,
  in_app_enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, tenant_id)
);
alter table public.notification_preferences enable row level security;
drop policy if exists "Users manage their own notification preferences" on public.notification_preferences;
create policy "Users manage their own notification preferences"
  on public.notification_preferences for all to authenticated
  using (user_id = (select auth.uid()) and exists (
    select 1 from public.tenant_members tm where tm.tenant_id = notification_preferences.tenant_id and tm.user_id = (select auth.uid())
  ))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.tenant_members tm where tm.tenant_id = notification_preferences.tenant_id and tm.user_id = (select auth.uid())
  ));
grant select, insert, update, delete on public.notification_preferences to authenticated;

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  recipient_email text,
  recipient_name text,
  event_key text not null,
  title text not null,
  body text not null,
  action_url text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  email_sent_at timestamptz,
  push_sent_at timestamptz,
  dispatch_error text,
  constraint notifications_title_length check (char_length(title) between 1 and 140),
  constraint notifications_body_length check (char_length(body) between 1 and 400),
  constraint notifications_action_url_local check (action_url like '/app/%' or action_url like '/s/%'),
  constraint notifications_recipient_present check (user_id is not null or recipient_email is not null)
);
create index if not exists notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications (user_id, created_at desc) where read_at is null;
alter table public.notifications enable row level security;
drop policy if exists "Users read their own notifications" on public.notifications;
create policy "Users read their own notifications" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "Users mark their own notifications read" on public.notifications;
create policy "Users mark their own notifications read" on public.notifications for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, update on public.notifications to authenticated;
grant all on public.notifications to service_role;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  endpoint text not null,
  subscription jsonb not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  constraint push_subscription_endpoint_https check (endpoint like 'https://%'),
  constraint push_subscription_identity_unique unique (user_id, tenant_id, endpoint)
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id, tenant_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists "Users manage their own push subscriptions" on public.push_subscriptions;
create policy "Users manage their own push subscriptions" on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid()) and exists (
    select 1 from public.tenant_members tm where tm.tenant_id = push_subscriptions.tenant_id and tm.user_id = (select auth.uid())
  ))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.tenant_members tm where tm.tenant_id = push_subscriptions.tenant_id and tm.user_id = (select auth.uid())
  ));
grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;

create or replace function public.verify_notification_dispatch_token(p_token text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select coalesce((select dispatch_token = p_token from public.notification_system_config where id = true), false);
$$;
revoke all on function public.verify_notification_dispatch_token(text) from public, anon, authenticated;
grant execute on function public.verify_notification_dispatch_token(text) to service_role;

create or replace function public.get_notification_vapid_public_key()
returns text
language sql
security definer
set search_path = public
as $$
  select vapid_public_key from public.notification_system_config where id = true;
$$;
revoke all on function public.get_notification_vapid_public_key() from public;
grant execute on function public.get_notification_vapid_public_key() to anon, authenticated, service_role;

create or replace function public.enqueue_tenant_notification(
  p_tenant_id uuid,
  p_actor uuid,
  p_event_key text,
  p_title text,
  p_body text,
  p_action_url text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  member record;
begin
  if p_tenant_id is null then return; end if;
  for member in
    select tm.user_id
    from public.tenant_members tm
    left join public.notification_preferences np
      on np.user_id = tm.user_id and np.tenant_id = tm.tenant_id
    where tm.tenant_id = p_tenant_id
      and (p_actor is null or tm.user_id <> p_actor)
      and coalesce(np.in_app_enabled, true)
  loop
    insert into public.notifications (tenant_id, user_id, event_key, title, body, action_url)
    values (p_tenant_id, member.user_id, p_event_key, left(p_title, 140), left(p_body, 400), p_action_url);
  end loop;
end;
$$;
revoke all on function public.enqueue_tenant_notification(uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.enqueue_tenant_notification(uuid,uuid,text,text,text,text) to service_role;

create or replace function public.notify_record_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sector text;
  v_slug text;
  v_label text;
  v_title text;
  v_body text;
  v_action text;
  v_actor uuid := auth.uid();
  v_changed boolean := TG_OP = 'INSERT';
begin
  if TG_OP = 'UPDATE' then
    v_changed := coalesce(NEW.status, '') is distinct from coalesce(OLD.status, '');
    if not v_changed then return NEW; end if;
  end if;
  if NEW.kind in ('audit', 'notification', 'material_movement', 'cash_shift') then return NEW; end if;

  select sector, slug into v_sector, v_slug from public.tenants where id = NEW.tenant_id;
  v_label := case NEW.kind
    when 'lead' then 'Demande de contact'
    when 'appointment' then 'Rendez-vous'
    when 'booking' then 'Réservation'
    when 'student' then 'Préinscription scolaire'
    when 'quote' then 'Devis'
    when 'invoice' then 'Facture'
    when 'payment' then 'Paiement'
    when 'task' then 'Tâche'
    when 'project' then 'Chantier / projet'
    when 'expense' then 'Dépense'
    when 'material' then 'Matériel / stock'
    when 'class' then 'Classe'
    when 'grade' then 'Note scolaire'
    when 'patient' then 'Dossier patient'
    when 'product' then 'Produit'
    when 'room' then 'Chambre'
    else initcap(replace(NEW.kind, '_', ' '))
  end;
  v_title := case when TG_OP = 'INSERT' then 'Nouvelle entrée : ' || v_label else v_label || ' mis à jour' end;
  v_body := left(coalesce(nullif(NEW.title, ''), v_label) || case when coalesce(NEW.status, '') <> '' then ' · ' || NEW.status else '' end, 400);
  v_action := '/app/' || v_slug || '/m/' || NEW.kind;
  perform public.enqueue_tenant_notification(NEW.tenant_id, v_actor, 'record.' || NEW.kind || '.' || lower(TG_OP), v_title, v_body, v_action);
  if TG_OP = 'INSERT' and NEW.kind in ('lead', 'appointment', 'booking', 'student') then
    if coalesce(NEW.data->>'email', '') ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}
end;
$$;
drop trigger if exists notifications_for_record_activity on public.records;
create trigger notifications_for_record_activity after insert or update of status on public.records
for each row execute function public.notify_record_activity();

create or replace function public.notify_order_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_actor uuid := auth.uid();
  v_event text;
  v_title text;
  v_body text;
begin
  select slug into v_slug from public.tenants where id = NEW.tenant_id;
  if TG_OP = 'INSERT' then
    v_event := 'order.created';
    v_title := 'Nouvelle commande reçue';
    v_body := 'Commande #' || NEW.number || ' · ' || coalesce(NEW.customer_name, 'Client') || ' · ' || to_char(coalesce(NEW.total, 0), 'FM999G999G990D00');
  elsif NEW.status is distinct from OLD.status then
    v_event := 'order.status.' || NEW.status;
    v_title := 'Commande #' || NEW.number || ' : ' || replace(NEW.status, '_', ' ');
    v_body := coalesce(NEW.customer_name, 'Client') || ' · le statut de la commande a changé';
  elsif NEW.payment_status is distinct from OLD.payment_status then
    v_event := 'order.payment.' || coalesce(NEW.payment_status, 'updated');
    v_title := 'Paiement de la commande #' || NEW.number;
    v_body := 'Statut du paiement : ' || coalesce(NEW.payment_status, 'mis à jour');
  else
    return NEW;
  end if;
  perform public.enqueue_tenant_notification(NEW.tenant_id, v_actor, v_event, v_title, v_body, '/app/' || v_slug || '/orders');
  if (TG_OP = 'INSERT' or NEW.status is distinct from OLD.status or NEW.payment_status is distinct from OLD.payment_status) then
    insert into public.notifications (tenant_id, user_id, recipient_email, recipient_name, event_key, title, body, action_url)
    select NEW.tenant_id, null, c.email, c.name, 'customer.' || v_event,
      case when TG_OP = 'INSERT' then 'Votre commande a bien été reçue' when NEW.payment_status is distinct from OLD.payment_status and NEW.payment_status = 'paid' then 'Paiement confirmé' else 'Mise à jour de votre commande' end,
      case when TG_OP = 'INSERT' then 'Votre commande #' || NEW.number || ' auprès de ' || coalesce((select name from public.tenants where id = NEW.tenant_id), 'notre établissement') || ' a bien été enregistrée.'
        when NEW.payment_status is distinct from OLD.payment_status and NEW.payment_status = 'paid' then 'Le paiement de votre commande #' || NEW.number || ' a été confirmé.'
        else 'Le statut de votre commande #' || NEW.number || ' est désormais : ' || replace(NEW.status, '_', ' ') || '.' end,
      '/s/' || v_slug
    from public.customers c
    where c.id = NEW.customer_id and c.tenant_id = NEW.tenant_id and coalesce(c.email, '') ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}
end;
$$;
drop trigger if exists notifications_for_order_activity on public.orders;
create trigger notifications_for_order_activity after insert or update of status, payment_status on public.orders
for each row execute function public.notify_order_activity();

create or replace function public.notify_reservation_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_actor uuid := auth.uid();
  v_title text;
  v_body text;
begin
  select slug into v_slug from public.tenants where id = NEW.tenant_id;
  if TG_OP = 'INSERT' then
    v_title := 'Nouvelle réservation';
    v_body := coalesce(NEW.customer_name, 'Client') || ' · ' || to_char(NEW.starts_at at time zone 'UTC', 'DD/MM/YYYY HH24:MI') || ' UTC · ' || NEW.party_size || ' personne(s)';
  elsif NEW.status is distinct from OLD.status then
    v_title := 'Réservation mise à jour';
    v_body := coalesce(NEW.customer_name, 'Client') || ' · ' || coalesce(NEW.status, 'statut modifié');
  else
    return NEW;
  end if;
  perform public.enqueue_tenant_notification(NEW.tenant_id, v_actor, 'reservation.' || lower(TG_OP) || '.' || coalesce(NEW.status, ''), v_title, v_body, '/app/' || v_slug || '/reservations');
  if coalesce(NEW.email, '') ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}
end;
$$;
drop trigger if exists notifications_for_reservation_activity on public.reservations;
create trigger notifications_for_reservation_activity after insert or update of status on public.reservations
for each row execute function public.notify_reservation_activity();

create or replace function public.dispatch_notification_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
begin
  select dispatch_token into v_token from public.notification_system_config where id = true;
  if v_token is null then return NEW; end if;
  perform net.http_post(
    url := 'https://oibvuplacrxpycqcfwmy.supabase.co/functions/v1/eloogo-notification-dispatch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-eloogo-dispatch-token', v_token),
    body := jsonb_build_object('notification_id', NEW.id)
  );
  return NEW;
exception when others then
  -- Inbox persistence must never fail because the asynchronous push/email dispatcher is unavailable.
  raise warning 'ElooGo notification dispatch could not be queued: %', SQLERRM;
  return NEW;
end;
$$;
drop trigger if exists dispatch_notification_after_insert on public.notifications;
create trigger dispatch_notification_after_insert after insert on public.notifications
for each row execute function public.dispatch_notification_after_insert();

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
 then
      insert into public.notifications (tenant_id, user_id, recipient_email, recipient_name, event_key, title, body, action_url)
      values (
        NEW.tenant_id, null, left(NEW.data->>'email', 320), left(coalesce(NEW.data->>'name', NEW.title, ''), 120),
        'public_request.received.' || NEW.kind,
        case NEW.kind when 'appointment' then 'Votre demande de rendez-vous a été reçue' when 'booking' then 'Votre demande de réservation a été reçue' when 'student' then 'Votre demande de préinscription a été reçue' else 'Votre demande a été reçue' end,
        'Merci. Votre demande a bien été transmise à ' || coalesce((select name from public.tenants where id = NEW.tenant_id), 'cet établissement') || '. Son équipe reviendra vers vous.',
        '/s/' || v_slug
      );
    end if;
  end if;
  return NEW;
end;
$$;
drop trigger if exists notifications_for_record_activity on public.records;
create trigger notifications_for_record_activity after insert or update of status on public.records
for each row execute function public.notify_record_activity();

create or replace function public.notify_order_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_actor uuid := auth.uid();
  v_event text;
  v_title text;
  v_body text;
begin
  select slug into v_slug from public.tenants where id = NEW.tenant_id;
  if TG_OP = 'INSERT' then
    v_event := 'order.created';
    v_title := 'Nouvelle commande reçue';
    v_body := 'Commande #' || NEW.number || ' · ' || coalesce(NEW.customer_name, 'Client') || ' · ' || to_char(coalesce(NEW.total, 0), 'FM999G999G990D00');
  elsif NEW.status is distinct from OLD.status then
    v_event := 'order.status.' || NEW.status;
    v_title := 'Commande #' || NEW.number || ' : ' || replace(NEW.status, '_', ' ');
    v_body := coalesce(NEW.customer_name, 'Client') || ' · le statut de la commande a changé';
  elsif NEW.payment_status is distinct from OLD.payment_status then
    v_event := 'order.payment.' || coalesce(NEW.payment_status, 'updated');
    v_title := 'Paiement de la commande #' || NEW.number;
    v_body := 'Statut du paiement : ' || coalesce(NEW.payment_status, 'mis à jour');
  else
    return NEW;
  end if;
  perform public.enqueue_tenant_notification(NEW.tenant_id, v_actor, v_event, v_title, v_body, '/app/' || v_slug || '/orders');
  return NEW;
end;
$$;
drop trigger if exists notifications_for_order_activity on public.orders;
create trigger notifications_for_order_activity after insert or update of status, payment_status on public.orders
for each row execute function public.notify_order_activity();

create or replace function public.notify_reservation_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_actor uuid := auth.uid();
  v_title text;
  v_body text;
begin
  select slug into v_slug from public.tenants where id = NEW.tenant_id;
  if TG_OP = 'INSERT' then
    v_title := 'Nouvelle réservation';
    v_body := coalesce(NEW.customer_name, 'Client') || ' · ' || to_char(NEW.starts_at at time zone 'UTC', 'DD/MM/YYYY HH24:MI') || ' UTC · ' || NEW.party_size || ' personne(s)';
  elsif NEW.status is distinct from OLD.status then
    v_title := 'Réservation mise à jour';
    v_body := coalesce(NEW.customer_name, 'Client') || ' · ' || coalesce(NEW.status, 'statut modifié');
  else
    return NEW;
  end if;
  perform public.enqueue_tenant_notification(NEW.tenant_id, v_actor, 'reservation.' || lower(TG_OP) || '.' || coalesce(NEW.status, ''), v_title, v_body, '/app/' || v_slug || '/reservations');
  return NEW;
end;
$$;
drop trigger if exists notifications_for_reservation_activity on public.reservations;
create trigger notifications_for_reservation_activity after insert or update of status on public.reservations
for each row execute function public.notify_reservation_activity();

create or replace function public.dispatch_notification_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
begin
  select dispatch_token into v_token from public.notification_system_config where id = true;
  if v_token is null then return NEW; end if;
  perform net.http_post(
    url := 'https://oibvuplacrxpycqcfwmy.supabase.co/functions/v1/eloogo-notification-dispatch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-eloogo-dispatch-token', v_token),
    body := jsonb_build_object('notification_id', NEW.id)
  );
  return NEW;
exception when others then
  -- Inbox persistence must never fail because the asynchronous push/email dispatcher is unavailable.
  raise warning 'ElooGo notification dispatch could not be queued: %', SQLERRM;
  return NEW;
end;
$$;
drop trigger if exists dispatch_notification_after_insert on public.notifications;
create trigger dispatch_notification_after_insert after insert on public.notifications
for each row execute function public.dispatch_notification_after_insert();

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
;
  end if;
  return NEW;
end;
$$;
drop trigger if exists notifications_for_order_activity on public.orders;
create trigger notifications_for_order_activity after insert or update of status, payment_status on public.orders
for each row execute function public.notify_order_activity();

create or replace function public.notify_reservation_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_actor uuid := auth.uid();
  v_title text;
  v_body text;
begin
  select slug into v_slug from public.tenants where id = NEW.tenant_id;
  if TG_OP = 'INSERT' then
    v_title := 'Nouvelle réservation';
    v_body := coalesce(NEW.customer_name, 'Client') || ' · ' || to_char(NEW.starts_at at time zone 'UTC', 'DD/MM/YYYY HH24:MI') || ' UTC · ' || NEW.party_size || ' personne(s)';
  elsif NEW.status is distinct from OLD.status then
    v_title := 'Réservation mise à jour';
    v_body := coalesce(NEW.customer_name, 'Client') || ' · ' || coalesce(NEW.status, 'statut modifié');
  else
    return NEW;
  end if;
  perform public.enqueue_tenant_notification(NEW.tenant_id, v_actor, 'reservation.' || lower(TG_OP) || '.' || coalesce(NEW.status, ''), v_title, v_body, '/app/' || v_slug || '/reservations');
  return NEW;
end;
$$;
drop trigger if exists notifications_for_reservation_activity on public.reservations;
create trigger notifications_for_reservation_activity after insert or update of status on public.reservations
for each row execute function public.notify_reservation_activity();

create or replace function public.dispatch_notification_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
begin
  select dispatch_token into v_token from public.notification_system_config where id = true;
  if v_token is null then return NEW; end if;
  perform net.http_post(
    url := 'https://oibvuplacrxpycqcfwmy.supabase.co/functions/v1/eloogo-notification-dispatch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-eloogo-dispatch-token', v_token),
    body := jsonb_build_object('notification_id', NEW.id)
  );
  return NEW;
exception when others then
  -- Inbox persistence must never fail because the asynchronous push/email dispatcher is unavailable.
  raise warning 'ElooGo notification dispatch could not be queued: %', SQLERRM;
  return NEW;
end;
$$;
drop trigger if exists dispatch_notification_after_insert on public.notifications;
create trigger dispatch_notification_after_insert after insert on public.notifications
for each row execute function public.dispatch_notification_after_insert();

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
 then
      insert into public.notifications (tenant_id, user_id, recipient_email, recipient_name, event_key, title, body, action_url)
      values (
        NEW.tenant_id, null, left(NEW.data->>'email', 320), left(coalesce(NEW.data->>'name', NEW.title, ''), 120),
        'public_request.received.' || NEW.kind,
        case NEW.kind when 'appointment' then 'Votre demande de rendez-vous a été reçue' when 'booking' then 'Votre demande de réservation a été reçue' when 'student' then 'Votre demande de préinscription a été reçue' else 'Votre demande a été reçue' end,
        'Merci. Votre demande a bien été transmise à ' || coalesce((select name from public.tenants where id = NEW.tenant_id), 'cet établissement') || '. Son équipe reviendra vers vous.',
        '/s/' || v_slug
      );
    end if;
  end if;
  return NEW;
end;
$$;
drop trigger if exists notifications_for_record_activity on public.records;
create trigger notifications_for_record_activity after insert or update of status on public.records
for each row execute function public.notify_record_activity();

create or replace function public.notify_order_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_actor uuid := auth.uid();
  v_event text;
  v_title text;
  v_body text;
begin
  select slug into v_slug from public.tenants where id = NEW.tenant_id;
  if TG_OP = 'INSERT' then
    v_event := 'order.created';
    v_title := 'Nouvelle commande reçue';
    v_body := 'Commande #' || NEW.number || ' · ' || coalesce(NEW.customer_name, 'Client') || ' · ' || to_char(coalesce(NEW.total, 0), 'FM999G999G990D00');
  elsif NEW.status is distinct from OLD.status then
    v_event := 'order.status.' || NEW.status;
    v_title := 'Commande #' || NEW.number || ' : ' || replace(NEW.status, '_', ' ');
    v_body := coalesce(NEW.customer_name, 'Client') || ' · le statut de la commande a changé';
  elsif NEW.payment_status is distinct from OLD.payment_status then
    v_event := 'order.payment.' || coalesce(NEW.payment_status, 'updated');
    v_title := 'Paiement de la commande #' || NEW.number;
    v_body := 'Statut du paiement : ' || coalesce(NEW.payment_status, 'mis à jour');
  else
    return NEW;
  end if;
  perform public.enqueue_tenant_notification(NEW.tenant_id, v_actor, v_event, v_title, v_body, '/app/' || v_slug || '/orders');
  return NEW;
end;
$$;
drop trigger if exists notifications_for_order_activity on public.orders;
create trigger notifications_for_order_activity after insert or update of status, payment_status on public.orders
for each row execute function public.notify_order_activity();

create or replace function public.notify_reservation_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_actor uuid := auth.uid();
  v_title text;
  v_body text;
begin
  select slug into v_slug from public.tenants where id = NEW.tenant_id;
  if TG_OP = 'INSERT' then
    v_title := 'Nouvelle réservation';
    v_body := coalesce(NEW.customer_name, 'Client') || ' · ' || to_char(NEW.starts_at at time zone 'UTC', 'DD/MM/YYYY HH24:MI') || ' UTC · ' || NEW.party_size || ' personne(s)';
  elsif NEW.status is distinct from OLD.status then
    v_title := 'Réservation mise à jour';
    v_body := coalesce(NEW.customer_name, 'Client') || ' · ' || coalesce(NEW.status, 'statut modifié');
  else
    return NEW;
  end if;
  perform public.enqueue_tenant_notification(NEW.tenant_id, v_actor, 'reservation.' || lower(TG_OP) || '.' || coalesce(NEW.status, ''), v_title, v_body, '/app/' || v_slug || '/reservations');
  return NEW;
end;
$$;
drop trigger if exists notifications_for_reservation_activity on public.reservations;
create trigger notifications_for_reservation_activity after insert or update of status on public.reservations
for each row execute function public.notify_reservation_activity();

create or replace function public.dispatch_notification_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
begin
  select dispatch_token into v_token from public.notification_system_config where id = true;
  if v_token is null then return NEW; end if;
  perform net.http_post(
    url := 'https://oibvuplacrxpycqcfwmy.supabase.co/functions/v1/eloogo-notification-dispatch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-eloogo-dispatch-token', v_token),
    body := jsonb_build_object('notification_id', NEW.id)
  );
  return NEW;
exception when others then
  -- Inbox persistence must never fail because the asynchronous push/email dispatcher is unavailable.
  raise warning 'ElooGo notification dispatch could not be queued: %', SQLERRM;
  return NEW;
end;
$$;
drop trigger if exists dispatch_notification_after_insert on public.notifications;
create trigger dispatch_notification_after_insert after insert on public.notifications
for each row execute function public.dispatch_notification_after_insert();

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
 then
    insert into public.notifications (tenant_id, user_id, recipient_email, recipient_name, event_key, title, body, action_url)
    values (NEW.tenant_id, null, NEW.email, NEW.customer_name,
      'customer.reservation.' || lower(TG_OP) || '.' || coalesce(NEW.status, ''),
      case when TG_OP = 'INSERT' then 'Votre demande de réservation a été reçue' else 'Mise à jour de votre réservation' end,
      case when TG_OP = 'INSERT' then 'Votre demande pour le ' || to_char(NEW.starts_at, 'DD/MM/YYYY HH24:MI') || ' a été transmise à ' || coalesce((select name from public.tenants where id = NEW.tenant_id), 'cet établissement') || '.'
        else 'Votre réservation est désormais : ' || coalesce(NEW.status, 'mise à jour') || '.' end,
      '/s/' || v_slug
    );
  end if;
  return NEW;
end;
$$;
drop trigger if exists notifications_for_reservation_activity on public.reservations;
create trigger notifications_for_reservation_activity after insert or update of status on public.reservations
for each row execute function public.notify_reservation_activity();

create or replace function public.dispatch_notification_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
begin
  select dispatch_token into v_token from public.notification_system_config where id = true;
  if v_token is null then return NEW; end if;
  perform net.http_post(
    url := 'https://oibvuplacrxpycqcfwmy.supabase.co/functions/v1/eloogo-notification-dispatch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-eloogo-dispatch-token', v_token),
    body := jsonb_build_object('notification_id', NEW.id)
  );
  return NEW;
exception when others then
  -- Inbox persistence must never fail because the asynchronous push/email dispatcher is unavailable.
  raise warning 'ElooGo notification dispatch could not be queued: %', SQLERRM;
  return NEW;
end;
$$;
drop trigger if exists dispatch_notification_after_insert on public.notifications;
create trigger dispatch_notification_after_insert after insert on public.notifications
for each row execute function public.dispatch_notification_after_insert();

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
 then
      insert into public.notifications (tenant_id, user_id, recipient_email, recipient_name, event_key, title, body, action_url)
      values (
        NEW.tenant_id, null, left(NEW.data->>'email', 320), left(coalesce(NEW.data->>'name', NEW.title, ''), 120),
        'public_request.received.' || NEW.kind,
        case NEW.kind when 'appointment' then 'Votre demande de rendez-vous a été reçue' when 'booking' then 'Votre demande de réservation a été reçue' when 'student' then 'Votre demande de préinscription a été reçue' else 'Votre demande a été reçue' end,
        'Merci. Votre demande a bien été transmise à ' || coalesce((select name from public.tenants where id = NEW.tenant_id), 'cet établissement') || '. Son équipe reviendra vers vous.',
        '/s/' || v_slug
      );
    end if;
  end if;
  return NEW;
end;
$$;
drop trigger if exists notifications_for_record_activity on public.records;
create trigger notifications_for_record_activity after insert or update of status on public.records
for each row execute function public.notify_record_activity();

create or replace function public.notify_order_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_actor uuid := auth.uid();
  v_event text;
  v_title text;
  v_body text;
begin
  select slug into v_slug from public.tenants where id = NEW.tenant_id;
  if TG_OP = 'INSERT' then
    v_event := 'order.created';
    v_title := 'Nouvelle commande reçue';
    v_body := 'Commande #' || NEW.number || ' · ' || coalesce(NEW.customer_name, 'Client') || ' · ' || to_char(coalesce(NEW.total, 0), 'FM999G999G990D00');
  elsif NEW.status is distinct from OLD.status then
    v_event := 'order.status.' || NEW.status;
    v_title := 'Commande #' || NEW.number || ' : ' || replace(NEW.status, '_', ' ');
    v_body := coalesce(NEW.customer_name, 'Client') || ' · le statut de la commande a changé';
  elsif NEW.payment_status is distinct from OLD.payment_status then
    v_event := 'order.payment.' || coalesce(NEW.payment_status, 'updated');
    v_title := 'Paiement de la commande #' || NEW.number;
    v_body := 'Statut du paiement : ' || coalesce(NEW.payment_status, 'mis à jour');
  else
    return NEW;
  end if;
  perform public.enqueue_tenant_notification(NEW.tenant_id, v_actor, v_event, v_title, v_body, '/app/' || v_slug || '/orders');
  return NEW;
end;
$$;
drop trigger if exists notifications_for_order_activity on public.orders;
create trigger notifications_for_order_activity after insert or update of status, payment_status on public.orders
for each row execute function public.notify_order_activity();

create or replace function public.notify_reservation_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_actor uuid := auth.uid();
  v_title text;
  v_body text;
begin
  select slug into v_slug from public.tenants where id = NEW.tenant_id;
  if TG_OP = 'INSERT' then
    v_title := 'Nouvelle réservation';
    v_body := coalesce(NEW.customer_name, 'Client') || ' · ' || to_char(NEW.starts_at at time zone 'UTC', 'DD/MM/YYYY HH24:MI') || ' UTC · ' || NEW.party_size || ' personne(s)';
  elsif NEW.status is distinct from OLD.status then
    v_title := 'Réservation mise à jour';
    v_body := coalesce(NEW.customer_name, 'Client') || ' · ' || coalesce(NEW.status, 'statut modifié');
  else
    return NEW;
  end if;
  perform public.enqueue_tenant_notification(NEW.tenant_id, v_actor, 'reservation.' || lower(TG_OP) || '.' || coalesce(NEW.status, ''), v_title, v_body, '/app/' || v_slug || '/reservations');
  return NEW;
end;
$$;
drop trigger if exists notifications_for_reservation_activity on public.reservations;
create trigger notifications_for_reservation_activity after insert or update of status on public.reservations
for each row execute function public.notify_reservation_activity();

create or replace function public.dispatch_notification_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
begin
  select dispatch_token into v_token from public.notification_system_config where id = true;
  if v_token is null then return NEW; end if;
  perform net.http_post(
    url := 'https://oibvuplacrxpycqcfwmy.supabase.co/functions/v1/eloogo-notification-dispatch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-eloogo-dispatch-token', v_token),
    body := jsonb_build_object('notification_id', NEW.id)
  );
  return NEW;
exception when others then
  -- Inbox persistence must never fail because the asynchronous push/email dispatcher is unavailable.
  raise warning 'ElooGo notification dispatch could not be queued: %', SQLERRM;
  return NEW;
end;
$$;
drop trigger if exists dispatch_notification_after_insert on public.notifications;
create trigger dispatch_notification_after_insert after insert on public.notifications
for each row execute function public.dispatch_notification_after_insert();

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
;
  end if;
  return NEW;
end;
$$;
drop trigger if exists notifications_for_order_activity on public.orders;
create trigger notifications_for_order_activity after insert or update of status, payment_status on public.orders
for each row execute function public.notify_order_activity();

create or replace function public.notify_reservation_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_actor uuid := auth.uid();
  v_title text;
  v_body text;
begin
  select slug into v_slug from public.tenants where id = NEW.tenant_id;
  if TG_OP = 'INSERT' then
    v_title := 'Nouvelle réservation';
    v_body := coalesce(NEW.customer_name, 'Client') || ' · ' || to_char(NEW.starts_at at time zone 'UTC', 'DD/MM/YYYY HH24:MI') || ' UTC · ' || NEW.party_size || ' personne(s)';
  elsif NEW.status is distinct from OLD.status then
    v_title := 'Réservation mise à jour';
    v_body := coalesce(NEW.customer_name, 'Client') || ' · ' || coalesce(NEW.status, 'statut modifié');
  else
    return NEW;
  end if;
  perform public.enqueue_tenant_notification(NEW.tenant_id, v_actor, 'reservation.' || lower(TG_OP) || '.' || coalesce(NEW.status, ''), v_title, v_body, '/app/' || v_slug || '/reservations');
  return NEW;
end;
$$;
drop trigger if exists notifications_for_reservation_activity on public.reservations;
create trigger notifications_for_reservation_activity after insert or update of status on public.reservations
for each row execute function public.notify_reservation_activity();

create or replace function public.dispatch_notification_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
begin
  select dispatch_token into v_token from public.notification_system_config where id = true;
  if v_token is null then return NEW; end if;
  perform net.http_post(
    url := 'https://oibvuplacrxpycqcfwmy.supabase.co/functions/v1/eloogo-notification-dispatch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-eloogo-dispatch-token', v_token),
    body := jsonb_build_object('notification_id', NEW.id)
  );
  return NEW;
exception when others then
  -- Inbox persistence must never fail because the asynchronous push/email dispatcher is unavailable.
  raise warning 'ElooGo notification dispatch could not be queued: %', SQLERRM;
  return NEW;
end;
$$;
drop trigger if exists dispatch_notification_after_insert on public.notifications;
create trigger dispatch_notification_after_insert after insert on public.notifications
for each row execute function public.dispatch_notification_after_insert();

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
 then
      insert into public.notifications (tenant_id, user_id, recipient_email, recipient_name, event_key, title, body, action_url)
      values (
        NEW.tenant_id, null, left(NEW.data->>'email', 320), left(coalesce(NEW.data->>'name', NEW.title, ''), 120),
        'public_request.received.' || NEW.kind,
        case NEW.kind when 'appointment' then 'Votre demande de rendez-vous a été reçue' when 'booking' then 'Votre demande de réservation a été reçue' when 'student' then 'Votre demande de préinscription a été reçue' else 'Votre demande a été reçue' end,
        'Merci. Votre demande a bien été transmise à ' || coalesce((select name from public.tenants where id = NEW.tenant_id), 'cet établissement') || '. Son équipe reviendra vers vous.',
        '/s/' || v_slug
      );
    end if;
  end if;
  return NEW;
end;
$$;
drop trigger if exists notifications_for_record_activity on public.records;
create trigger notifications_for_record_activity after insert or update of status on public.records
for each row execute function public.notify_record_activity();

create or replace function public.notify_order_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_actor uuid := auth.uid();
  v_event text;
  v_title text;
  v_body text;
begin
  select slug into v_slug from public.tenants where id = NEW.tenant_id;
  if TG_OP = 'INSERT' then
    v_event := 'order.created';
    v_title := 'Nouvelle commande reçue';
    v_body := 'Commande #' || NEW.number || ' · ' || coalesce(NEW.customer_name, 'Client') || ' · ' || to_char(coalesce(NEW.total, 0), 'FM999G999G990D00');
  elsif NEW.status is distinct from OLD.status then
    v_event := 'order.status.' || NEW.status;
    v_title := 'Commande #' || NEW.number || ' : ' || replace(NEW.status, '_', ' ');
    v_body := coalesce(NEW.customer_name, 'Client') || ' · le statut de la commande a changé';
  elsif NEW.payment_status is distinct from OLD.payment_status then
    v_event := 'order.payment.' || coalesce(NEW.payment_status, 'updated');
    v_title := 'Paiement de la commande #' || NEW.number;
    v_body := 'Statut du paiement : ' || coalesce(NEW.payment_status, 'mis à jour');
  else
    return NEW;
  end if;
  perform public.enqueue_tenant_notification(NEW.tenant_id, v_actor, v_event, v_title, v_body, '/app/' || v_slug || '/orders');
  return NEW;
end;
$$;
drop trigger if exists notifications_for_order_activity on public.orders;
create trigger notifications_for_order_activity after insert or update of status, payment_status on public.orders
for each row execute function public.notify_order_activity();

create or replace function public.notify_reservation_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_actor uuid := auth.uid();
  v_title text;
  v_body text;
begin
  select slug into v_slug from public.tenants where id = NEW.tenant_id;
  if TG_OP = 'INSERT' then
    v_title := 'Nouvelle réservation';
    v_body := coalesce(NEW.customer_name, 'Client') || ' · ' || to_char(NEW.starts_at at time zone 'UTC', 'DD/MM/YYYY HH24:MI') || ' UTC · ' || NEW.party_size || ' personne(s)';
  elsif NEW.status is distinct from OLD.status then
    v_title := 'Réservation mise à jour';
    v_body := coalesce(NEW.customer_name, 'Client') || ' · ' || coalesce(NEW.status, 'statut modifié');
  else
    return NEW;
  end if;
  perform public.enqueue_tenant_notification(NEW.tenant_id, v_actor, 'reservation.' || lower(TG_OP) || '.' || coalesce(NEW.status, ''), v_title, v_body, '/app/' || v_slug || '/reservations');
  return NEW;
end;
$$;
drop trigger if exists notifications_for_reservation_activity on public.reservations;
create trigger notifications_for_reservation_activity after insert or update of status on public.reservations
for each row execute function public.notify_reservation_activity();

create or replace function public.dispatch_notification_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
begin
  select dispatch_token into v_token from public.notification_system_config where id = true;
  if v_token is null then return NEW; end if;
  perform net.http_post(
    url := 'https://oibvuplacrxpycqcfwmy.supabase.co/functions/v1/eloogo-notification-dispatch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-eloogo-dispatch-token', v_token),
    body := jsonb_build_object('notification_id', NEW.id)
  );
  return NEW;
exception when others then
  -- Inbox persistence must never fail because the asynchronous push/email dispatcher is unavailable.
  raise warning 'ElooGo notification dispatch could not be queued: %', SQLERRM;
  return NEW;
end;
$$;
drop trigger if exists dispatch_notification_after_insert on public.notifications;
create trigger dispatch_notification_after_insert after insert on public.notifications
for each row execute function public.dispatch_notification_after_insert();

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

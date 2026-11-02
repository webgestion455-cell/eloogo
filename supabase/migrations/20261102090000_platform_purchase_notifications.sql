-- Notify Super Admins about confirmed platform purchases without flooding them with pending checkouts.
-- The existing platform_notifications AFTER INSERT trigger dispatches real-time, email and web-push delivery.

create or replace function public.notify_platform_subscription_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_plan_name text;
  v_event text;
  v_title text;
  v_body text;
begin
  select t.name into v_name from public.tenants t where t.id = new.tenant_id;
  select p.name into v_plan_name from public.plans p where p.code = new.plan_code;

  if new.status = 'active'
     and new.plan_code <> 'essentiel'
     and (tg_op = 'INSERT' or old.status is distinct from new.status or old.plan_code is distinct from new.plan_code) then
    v_event := 'platform.subscription.activated';
    v_title := 'Nouvel abonnement souscrit';
    v_body := coalesce(v_name, 'Entreprise') || ' · ' || coalesce(v_plan_name, new.plan_code)
      || ' · ' || coalesce(new.provider, 'paiement confirmé');
    perform public.notify_platform_admins(v_event, v_title, left(v_body, 400));
  elsif new.status in ('past_due','unpaid','cancelled','incomplete_expired')
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    v_event := 'platform.subscription.' || new.status;
    v_title := case when new.status in ('past_due','unpaid') then 'Abonnement à vérifier' else 'Abonnement terminé' end;
    v_body := coalesce(v_name, 'Entreprise') || ' · statut abonnement : ' || new.status
      || ' · plan ' || coalesce(new.plan_code, 'inconnu');
    perform public.notify_platform_admins(v_event, v_title, left(v_body, 400));
  end if;
  return new;
end;
$$;

create or replace function public.notify_platform_domain_purchase_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if new.source <> 'purchased' then return new; end if;
  if not (
    (new.status = 'pending_dns' and (tg_op = 'INSERT' or old.status is distinct from new.status))
    or
    (new.status = 'failed_refund' and (tg_op = 'INSERT' or old.status is distinct from new.status))
  ) then
    return new;
  end if;

  select t.name into v_name from public.tenants t where t.id = new.tenant_id;
  if new.status = 'pending_dns' then
    perform public.notify_platform_admins(
      'platform.domain.purchased',
      'Achat de domaine confirmé',
      left(coalesce(v_name, 'Entreprise') || ' · ' || new.hostname || ' · '
        || to_char(coalesce(new.price, 0), 'FM999G999G999G990D00') || ' ' || coalesce(new.currency, 'USD')
        || ' · Enregistrement en cours de configuration DNS.', 400)
    );
  else
    perform public.notify_platform_admins(
      'platform.domain.fulfillment_failed',
      'Échec de l’enregistrement d’un domaine',
      left(coalesce(v_name, 'Entreprise') || ' · ' || new.hostname
        || ' · Le paiement a été pris en compte mais l’enregistrement nécessite une vérification/remboursement.', 400)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists platform_domain_purchase_activity_notification on public.domains;
create trigger platform_domain_purchase_activity_notification
after insert or update of status on public.domains
for each row execute function public.notify_platform_domain_purchase_activity();

create or replace function public.notify_platform_live_message_purchase_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if new.status <> 'paid'
     or not (tg_op = 'INSERT' or old.status is distinct from new.status) then
    return new;
  end if;

  select t.name into v_name from public.tenants t where t.id = new.tenant_id;
  perform public.notify_platform_admins(
    'platform.live_messages.purchased',
    'Achat de crédits ElooGo Live',
    left(coalesce(v_name, 'Entreprise') || ' · '
      || to_char(new.message_quantity, 'FM999G999G999G990') || ' crédits · '
      || to_char(new.total_fcfa, 'FM999G999G999G990') || ' FCFA · Paiement confirmé.', 400)
  );
  return new;
end;
$$;

drop trigger if exists platform_live_message_purchase_activity_notification on public.tenant_live_message_purchases;
create trigger platform_live_message_purchase_activity_notification
after insert or update of status on public.tenant_live_message_purchases
for each row execute function public.notify_platform_live_message_purchase_activity();


-- Give every platform alert a validated section-level destination, so push taps land
-- in the correct Super Admin module even when the app was fully closed.
alter table public.platform_notifications
  drop constraint if exists platform_notifications_action_url_check;
alter table public.platform_notifications
  add constraint platform_notifications_action_url_check
  check (
    action_url = any (array['/admin'::text, '/support'::text])
    or action_url ~ '^/support[?]conversation=[0-9a-f-]{36} from public, anon, authenticated;
revoke all on function public.notify_platform_live_message_purchase_activity() from public, anon, authenticated;

    or action_url ~ '^/admin[?](conversation|contact)=[0-9a-f-]{36} from public, anon, authenticated;
revoke all on function public.notify_platform_live_message_purchase_activity() from public, anon, authenticated;

    or action_url ~ '^/admin[?]section=(business-discussions|site-visitors|contact-forms|outreach)&(conversation|contact)=[0-9a-f-]{36} from public, anon, authenticated;
revoke all on function public.notify_platform_live_message_purchase_activity() from public, anon, authenticated;

    or action_url ~ '^/admin[?]section=(overview|monitoring|tenants|users|staff|payouts|billing|plans|templates|appearance|flags|business-discussions|site-visitors|contact-forms|outreach|logs|payments|maintenance|email-brand) from public, anon, authenticated;
revoke all on function public.notify_platform_live_message_purchase_activity() from public, anon, authenticated;

  );

create or replace function public.notify_platform_admins(p_event_key text, p_title text, p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $
declare
  a record;
  v_url text := '/admin';
begin
  if p_event_key like 'platform.subscription.%'
     or p_event_key like 'platform.domain.%'
     or p_event_key like 'platform.live_messages.%' then
    v_url := '/admin?section=billing';
  elsif p_event_key like 'platform.payment.%' then
    v_url := '/admin?section=payments';
  elsif p_event_key like 'payout.%' then
    v_url := '/admin?section=payouts';
  elsif p_event_key like 'platform.tenant.%' then
    v_url := '/admin?section=tenants';
  elsif p_event_key like 'platform.contact.%' then
    v_url := '/admin?section=contact-forms';
  elsif p_event_key like 'platform.email.%' then
    v_url := '/admin?section=outreach';
  elsif p_event_key like 'platform.public.%' then
    v_url := '/admin?section=site-visitors';
  elsif p_event_key like 'support.%' then
    v_url := '/admin?section=business-discussions';
  end if;

  for a in
    select ur.user_id
    from public.user_roles ur
    left join public.platform_notification_preferences pref on pref.user_id = ur.user_id
    where ur.role::text = 'admin'
      and coalesce(pref.in_app_enabled, true)
  loop
    insert into public.platform_notifications(user_id, event_key, title, body, action_url)
    values(a.user_id, left(p_event_key,120), left(p_title,140), left(p_body,400), v_url);
  end loop;
end;
$;

revoke all on function public.notify_platform_domain_purchase_activity() from public, anon, authenticated;
revoke all on function public.notify_platform_live_message_purchase_activity() from public, anon, authenticated;

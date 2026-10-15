-- Manual direct Mobile Money orders need immediate staff/customer notifications,
-- while gateway-backed online orders must wait for provider confirmation.
alter table public.orders
  add column if not exists manual_payment_notified_at timestamptz;

create or replace function public.notify_manual_mobile_money_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_tenant_name text;
  v_customer_email text;
  v_customer_name text;
begin
  if new.source <> 'online'
     or new.payment_method <> 'mobile_money'
     or coalesce(new.payment_status, 'unpaid') <> 'unpaid'
     or new.manual_payment_notified_at is not null then
    return new;
  end if;

  select t.slug, t.name
    into v_slug, v_tenant_name
    from public.tenants t
   where t.id = new.tenant_id
     and t.status = 'active'
     and t.settings->>'payment_collection_mode' = 'direct';

  if v_slug is null then return new; end if;

  -- If a merchant FedaPay secret exists, this is a gateway checkout and its
  -- notification is deliberately deferred until the provider confirms payment.
  if exists (
    select 1 from public.tenant_payment_secrets s
     where s.tenant_id = new.tenant_id
       and nullif(btrim(s.fedapay_secret_key), '') is not null
  ) then
    return new;
  end if;

  perform public.enqueue_tenant_notification(
    new.tenant_id,
    null,
    'order.created',
    'Nouvelle commande reçue',
    'Commande #' || new.number || ' · ' || coalesce(new.customer_name, 'Client')
      || ' · ' || to_char(coalesce(new.total, 0), 'FM999G999G990D00')
      || ' · Paiement Mobile Money à confirmer',
    '/app/' || v_slug || '/orders'
  );

  select c.email, c.name
    into v_customer_email, v_customer_name
    from public.customers c
   where c.id = new.customer_id
     and c.tenant_id = new.tenant_id;

  if coalesce(v_customer_email, '') ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$' then
    insert into public.notifications(
      tenant_id, user_id, recipient_email, recipient_name, event_key, title, body,
      action_url, entity_type, entity_id
    )
    values (
      new.tenant_id, null, left(v_customer_email, 320), left(v_customer_name, 120),
      'customer.order.created',
      'Votre commande a bien été reçue',
      'Votre commande #' || new.number || ' auprès de ' || coalesce(v_tenant_name, 'cet établissement')
        || ' a bien été enregistrée. Le paiement Mobile Money sera confirmé par l''établissement.',
      '/track/' || new.tracking_token, 'order', new.id
    );
  end if;

  update public.orders
     set manual_payment_notified_at = now()
   where id = new.id
     and manual_payment_notified_at is null;

  return new;
end;
$$;

revoke all on function public.notify_manual_mobile_money_order() from public, anon, authenticated;
drop trigger if exists notify_manual_mobile_money_order_after_checkout on public.orders;
create trigger notify_manual_mobile_money_order_after_checkout
after update of payment_mode on public.orders
for each row execute function public.notify_manual_mobile_money_order();

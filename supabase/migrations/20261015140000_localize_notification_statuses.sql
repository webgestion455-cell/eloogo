-- Keep operational notification statuses readable in the language selected by each recipient.
create or replace function public.localize_notification_status_text(p_text text, p_locale text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_text text := replace(coalesce(p_text, ''), '_', ' ');
  v_english boolean := lower(coalesce(p_locale, 'fr')) like 'en%';
begin
  if v_english then
    v_text := regexp_replace(v_text, 'Nouvelle commande reçue', 'New order received', 'gi');
    v_text := regexp_replace(v_text, 'Votre commande a bien été reçue', 'Your order has been received', 'gi');
    v_text := regexp_replace(v_text, 'Une livraison vous a été assignée', 'A delivery has been assigned to you', 'gi');
    v_text := regexp_replace(v_text, 'Mise à jour de votre livraison', 'Delivery update', 'gi');
    v_text := regexp_replace(v_text, 'Livraison réattribuée', 'Delivery reassigned', 'gi');
    v_text := regexp_replace(v_text, 'Livraison assignée', 'Delivery assigned', 'gi');
    v_text := regexp_replace(v_text, 'Le statut de votre commande #', 'The status of your order #', 'gi');
    v_text := regexp_replace(v_text, 'Le paiement de votre commande #', 'The payment for your order #', 'gi');
    v_text := regexp_replace(v_text, 'Paiement de la commande #', 'Payment for order #', 'gi');
    v_text := regexp_replace(v_text, 'Paiement confirmé', 'Payment confirmed', 'gi');
    v_text := regexp_replace(v_text, 'Paiement non finalisé', 'Payment not completed', 'gi');
    v_text := regexp_replace(v_text, 'Commande annulée', 'Order cancelled', 'gi');
    v_text := regexp_replace(v_text, 'Votre commande #', 'Your order #', 'gi');
    v_text := regexp_replace(v_text, 'Commande #', 'Order #', 'gi');
    v_text := regexp_replace(v_text, 'Statut du paiement\s*:', 'Payment status:', 'gi');
    v_text := regexp_replace(v_text, 'a bien été enregistrée\.', 'has been placed.', 'gi');
    v_text := regexp_replace(v_text, 'a été confirmé\.', 'has been confirmed.', 'gi');
    v_text := regexp_replace(v_text, 'n[''’]a pas abouti', 'failed', 'gi');
    v_text := regexp_replace(v_text, 'est désormais\s*:', 'is now:', 'gi');
    v_text := regexp_replace(v_text, '\mEn cours de livraison\M', 'Out for delivery', 'gi');
    v_text := regexp_replace(v_text, '\mEn préparation\M', 'Preparing', 'gi');
    v_text := regexp_replace(v_text, '\mEn attente\M', 'Pending', 'gi');
    v_text := regexp_replace(v_text, '\mPrête?\M', 'Ready', 'gi');
    v_text := regexp_replace(v_text, '\mLivrée?\M', 'Delivered', 'gi');
    v_text := regexp_replace(v_text, '\mReçue?\M', 'Received', 'gi');
    v_text := regexp_replace(v_text, '\mTerminée?\M', 'Completed', 'gi');
    v_text := regexp_replace(v_text, '\mAnnulée?\M', 'Cancelled', 'gi');
    v_text := regexp_replace(v_text, '\mConfirmée?\M', 'Confirmed', 'gi');
    v_text := regexp_replace(v_text, '\mÉchoué[e]?\M', 'Failed', 'gi');
    v_text := regexp_replace(v_text, '\mready\M', 'Ready', 'gi');
    v_text := regexp_replace(v_text, '\mpreparing\M', 'Preparing', 'gi');
    v_text := regexp_replace(v_text, '\mout for delivery\M', 'Out for delivery', 'gi');
    v_text := regexp_replace(v_text, '\mdelivered\M', 'Delivered', 'gi');
    v_text := regexp_replace(v_text, '\mreceived\M', 'Received', 'gi');
    v_text := regexp_replace(v_text, '\mcompleted\M', 'Completed', 'gi');
    v_text := regexp_replace(v_text, '\mcancelled\M|\mcanceled\M', 'Cancelled', 'gi');
    v_text := regexp_replace(v_text, '\mpending\M', 'Pending', 'gi');
    v_text := regexp_replace(v_text, '\mconfirmed\M', 'Confirmed', 'gi');
    v_text := regexp_replace(v_text, '\mfailed\M', 'Failed', 'gi');
  else
    v_text := regexp_replace(v_text, '\mNew order received\M', 'Nouvelle commande reçue', 'gi');
    v_text := regexp_replace(v_text, '\mYour order #', 'Votre commande #', 'gi');
    v_text := regexp_replace(v_text, '\mPayment confirmed\M', 'Paiement confirmé', 'gi');
    v_text := regexp_replace(v_text, '\mOrder #', 'Commande #', 'gi');
    v_text := regexp_replace(v_text, '\mNew order received\M', 'Nouvelle commande reçue', 'gi');
    v_text := regexp_replace(v_text, '\mPreparing\M', 'En préparation', 'gi');
    v_text := regexp_replace(v_text, '\mOut for delivery\M', 'En cours de livraison', 'gi');
    v_text := regexp_replace(v_text, '\mReady\M', 'Prête', 'gi');
    v_text := regexp_replace(v_text, '\mDelivered\M', 'Livrée', 'gi');
    v_text := regexp_replace(v_text, '\mReceived\M', 'Reçue', 'gi');
    v_text := regexp_replace(v_text, '\mCompleted\M', 'Terminée', 'gi');
    v_text := regexp_replace(v_text, '\mCancelled\M|\mCanceled\M', 'Annulée', 'gi');
    v_text := regexp_replace(v_text, '\mPending\M', 'En attente', 'gi');
    v_text := regexp_replace(v_text, '\mConfirmed\M', 'Confirmée', 'gi');
    v_text := regexp_replace(v_text, '\mFailed\M', 'Échoué', 'gi');
  end if;
  return v_text;
end;
$$;

create or replace function public.localize_notification_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_locale text;
begin
  if new.user_id is not null then
    select p.locale into v_locale
      from public.profiles p
     where p.id = new.user_id;
  end if;

  if coalesce(v_locale, '') = '' and new.tenant_id is not null then
    select t.locale into v_locale
      from public.tenants t
     where t.id = new.tenant_id;
  end if;

  new.title := left(public.localize_notification_status_text(new.title, coalesce(v_locale, 'fr')), 140);
  new.body := left(public.localize_notification_status_text(new.body, coalesce(v_locale, 'fr')), 400);
  return new;
end;
$$;

drop trigger if exists notifications_localize_status_before_insert on public.notifications;
create trigger notifications_localize_status_before_insert
before insert on public.notifications
for each row execute function public.localize_notification_before_insert();

-- Also repair existing unread/read inbox items so users stop seeing raw English status tokens.
update public.notifications n
   set title = left(public.localize_notification_status_text(
         n.title,
         coalesce(
           (select p.locale from public.profiles p where p.id = n.user_id),
           (select t.locale from public.tenants t where t.id = n.tenant_id),
           'fr'
         )
       ), 140),
       body = left(public.localize_notification_status_text(
         n.body,
         coalesce(
           (select p.locale from public.profiles p where p.id = n.user_id),
           (select t.locale from public.tenants t where t.id = n.tenant_id),
           'fr'
         )
       ), 400);

revoke all on function public.localize_notification_status_text(text, text) from public, anon, authenticated;
revoke all on function public.localize_notification_before_insert() from public, anon, authenticated;
grant execute on function public.localize_notification_status_text(text, text) to service_role;

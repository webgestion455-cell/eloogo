-- Extend notification localization to common payment and platform statuses.
create or replace function public.localize_notification_status_text_extended(p_text text, p_locale text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_text text := public.localize_notification_status_text(p_text, p_locale);
  v_english boolean := lower(coalesce(p_locale, 'fr')) like 'en%';
begin
  if v_english then
    v_text := regexp_replace(v_text, 'En cours de virement', 'Processing payout', 'gi');
    v_text := regexp_replace(v_text, '\mPayé[e]?\M', 'Paid', 'gi');
    v_text := regexp_replace(v_text, '\mNon payé[e]?\M', 'Unpaid', 'gi');
    v_text := regexp_replace(v_text, '\mEn cours\M', 'Processing', 'gi');
    v_text := regexp_replace(v_text, '\mApprouvé[e]?\M', 'Approved', 'gi');
    v_text := regexp_replace(v_text, '\mRejeté[e]?\M', 'Rejected', 'gi');
    v_text := regexp_replace(v_text, '\mRemboursé[e]?\M', 'Refunded', 'gi');
    v_text := regexp_replace(v_text, 'En période d’essai|En période d''essai', 'Trial', 'gi');
    v_text := regexp_replace(v_text, 'Paiement en retard', 'Past due', 'gi');
    v_text := regexp_replace(v_text, '\mActif[s]?\M', 'Active', 'gi');
    v_text := regexp_replace(v_text, '\mSuspendu[e]?s?\M', 'Suspended', 'gi');
    v_text := regexp_replace(v_text, '\mNouveau\M', 'New', 'gi');
    v_text := regexp_replace(v_text, '\mEn examen\M', 'Under review', 'gi');
    v_text := regexp_replace(v_text, 'Présélectionné[e]?s?', 'Shortlisted', 'gi');
    v_text := regexp_replace(v_text, '\mContacté[e]?\M', 'Contacted', 'gi');
    v_text := regexp_replace(v_text, '\mAccepté[e]?\M', 'Accepted', 'gi');
    v_text := regexp_replace(v_text, '\mRefusé[e]?\M', 'Declined', 'gi');
    v_text := regexp_replace(v_text, '\mClôturé[e]?\M', 'Closed', 'gi');
    v_text := regexp_replace(v_text, '\mExpiré[e]?\M', 'Expired', 'gi');
    v_text := regexp_replace(v_text, '\mBrouillon\M', 'Draft', 'gi');
    v_text := regexp_replace(v_text, '\mPublié[e]?\M', 'Published', 'gi');
    v_text := regexp_replace(v_text, '\mVérifié[e]?\M', 'Verified', 'gi');
    v_text := regexp_replace(v_text, 'Non vérifié[e]?', 'Unverified', 'gi');
    v_text := regexp_replace(v_text, '\mActivé[e]?\M', 'Enabled', 'gi');
    v_text := regexp_replace(v_text, '\mDésactivé[e]?\M', 'Disabled', 'gi');
  else
    v_text := regexp_replace(v_text, '\mProcessing payout\M', 'Versement en cours', 'gi');
    v_text := regexp_replace(v_text, '\mPaid\M', 'Payé', 'gi');
    v_text := regexp_replace(v_text, '\mUnpaid\M', 'Non payé', 'gi');
    v_text := regexp_replace(v_text, '\mProcessing\M', 'En cours', 'gi');
    v_text := regexp_replace(v_text, '\mApproved\M', 'Approuvé', 'gi');
    v_text := regexp_replace(v_text, '\mRejected\M', 'Rejeté', 'gi');
    v_text := regexp_replace(v_text, '\mRefunded\M', 'Remboursé', 'gi');
    v_text := regexp_replace(v_text, '\mTrial\M', 'En période d’essai', 'gi');
    v_text := regexp_replace(v_text, '\mPast due\M', 'Paiement en retard', 'gi');
    v_text := regexp_replace(v_text, '\mActive\M', 'Actif', 'gi');
    v_text := regexp_replace(v_text, '\mSuspended\M', 'Suspendu', 'gi');
    v_text := regexp_replace(v_text, '\mNew\M', 'Nouveau', 'gi');
    v_text := regexp_replace(v_text, 'Under review', 'En examen', 'gi');
    v_text := regexp_replace(v_text, '\mShortlisted\M', 'Présélectionné', 'gi');
    v_text := regexp_replace(v_text, '\mContacted\M', 'Contacté', 'gi');
    v_text := regexp_replace(v_text, '\mAccepted\M', 'Accepté', 'gi');
    v_text := regexp_replace(v_text, '\mDeclined\M', 'Refusé', 'gi');
    v_text := regexp_replace(v_text, '\mClosed\M', 'Clôturé', 'gi');
    v_text := regexp_replace(v_text, '\mExpired\M', 'Expiré', 'gi');
    v_text := regexp_replace(v_text, '\mDraft\M', 'Brouillon', 'gi');
    v_text := regexp_replace(v_text, '\mPublished\M', 'Publié', 'gi');
    v_text := regexp_replace(v_text, '\mVerified\M', 'Vérifié', 'gi');
    v_text := regexp_replace(v_text, '\mUnverified\M', 'Non vérifié', 'gi');
    v_text := regexp_replace(v_text, '\mEnabled\M', 'Activé', 'gi');
    v_text := regexp_replace(v_text, '\mDisabled\M', 'Désactivé', 'gi');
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
declare v_locale text;
begin
  if new.user_id is not null then
    select p.locale into v_locale from public.profiles p where p.id = new.user_id;
  end if;
  if coalesce(v_locale, '') = '' and new.tenant_id is not null then
    select t.locale into v_locale from public.tenants t where t.id = new.tenant_id;
  end if;
  new.title := left(public.localize_notification_status_text_extended(new.title, coalesce(v_locale, 'fr')), 140);
  new.body := left(public.localize_notification_status_text_extended(new.body, coalesce(v_locale, 'fr')), 400);
  return new;
end;
$$;

update public.notifications n
set title = left(public.localize_notification_status_text_extended(n.title, coalesce((select p.locale from public.profiles p where p.id=n.user_id),(select t.locale from public.tenants t where t.id=n.tenant_id),'fr')),140),
    body = left(public.localize_notification_status_text_extended(n.body, coalesce((select p.locale from public.profiles p where p.id=n.user_id),(select t.locale from public.tenants t where t.id=n.tenant_id),'fr')),400);
revoke all on function public.localize_notification_status_text_extended(text,text) from public, anon, authenticated;
grant execute on function public.localize_notification_status_text_extended(text,text) to service_role;
revoke all on function public.localize_notification_before_insert() from public, anon, authenticated;

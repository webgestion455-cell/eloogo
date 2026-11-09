begin;

-- Restore the pre-mission tenant payment-secret schema. The previous migration
-- confirmed there were no Stripe tenant credentials to migrate back.
alter table public.tenant_payment_secrets
  add column if not exists stripe_secret_key text,
  add column if not exists stripe_publishable_key text;

-- Restore the exact RPC signature used by the pre-mission application.
create or replace function public.set_tenant_payment_secrets(
  p_tenant uuid,
  p_fedapay_secret_key text default null,
  p_fedapay_public_key text default null,
  p_stripe_secret_key text default null,
  p_stripe_publishable_key text default null
)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if auth.uid() is null or not public.has_tenant_permission(p_tenant, 'settings.manage') then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  insert into public.tenant_payment_secrets (
    tenant_id, fedapay_secret_key, fedapay_public_key,
    stripe_secret_key, stripe_publishable_key, updated_at
  ) values (
    p_tenant,
    nullif(trim(p_fedapay_secret_key), ''),
    nullif(trim(p_fedapay_public_key), ''),
    nullif(trim(p_stripe_secret_key), ''),
    nullif(trim(p_stripe_publishable_key), ''),
    now()
  )
  on conflict (tenant_id) do update set
    fedapay_secret_key = coalesce(nullif(trim(excluded.fedapay_secret_key), ''), tenant_payment_secrets.fedapay_secret_key),
    fedapay_public_key = coalesce(nullif(trim(excluded.fedapay_public_key), ''), tenant_payment_secrets.fedapay_public_key),
    stripe_secret_key = coalesce(nullif(trim(excluded.stripe_secret_key), ''), tenant_payment_secrets.stripe_secret_key),
    stripe_publishable_key = coalesce(nullif(trim(excluded.stripe_publishable_key), ''), tenant_payment_secrets.stripe_publishable_key),
    updated_at = now();

  return true;
end
$function$;

revoke execute on function public.set_tenant_payment_secrets(uuid, text, text, text, text) from public, anon;
grant execute on function public.set_tenant_payment_secrets(uuid, text, text, text, text) to authenticated, service_role;

-- Restore the provider status vocabulary from the pre-mission schema.
alter table public.payment_providers
  drop constraint if exists payment_providers_api_status_check;
alter table public.payment_providers
  add constraint payment_providers_api_status_check
  check (api_status = any (array[
    'not_checked'::text, 'connected'::text, 'error'::text, 'not_configured'::text
  ]));

-- Restore provider enablement/environment recorded before the mission.
-- QOSPAY was historically connected; FedaPay is left not_checked rather than
-- presenting an unverified current connection as successful.
update public.payment_providers
set enabled = true,
    environment = 'live',
    account_status = 'active',
    api_status = case when id = 'qospay' then 'connected' else 'not_checked' end,
    maintenance = false,
    last_error = null,
    last_checked_at = null,
    updated_at = now()
where id in ('fedapay','qospay');

update public.payment_providers
set enabled = false,
    environment = 'live',
    account_status = 'pending_verification',
    api_status = 'not_checked',
    maintenance = false,
    last_error = null,
    last_checked_at = null,
    updated_at = now()
where id = 'kkiapay';

-- Restore the original Benin priority from the pre-mission central-payment
-- migration: QOSPAY first, KKiaPay second.
update public.payment_routing_rules
set provider_order = array['qospay','kkiapay']::text[],
    updated_at = now()
where merchant_country = 'BJ'
  and payer_country = 'BJ'
  and purpose in ('eloogo_subscription','eloogo_live_credits','eloogo_domain','merchant_order','public_site')
  and method_id is null
  and currency is null;

commit;

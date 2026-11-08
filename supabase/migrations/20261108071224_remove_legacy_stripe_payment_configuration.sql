begin;

-- No Stripe tenant credentials exist in production. Remove the obsolete secret fields
-- and replace the RPC with a FedaPay-only signature. Existing payment history is untouched.
drop function if exists public.set_tenant_payment_secrets(uuid, text, text, text, text);

alter table public.tenant_payment_secrets
  drop column if exists stripe_secret_key,
  drop column if exists stripe_publishable_key;

update public.tenants
set settings = coalesce(settings, '{}'::jsonb)
  - 'direct_stripe_secret_key'
  - 'direct_stripe_publishable_key'
where coalesce(settings, '{}'::jsonb) ?| array[
  'direct_stripe_secret_key',
  'direct_stripe_publishable_key'
];

create or replace function public.set_tenant_payment_secrets(
  p_tenant uuid,
  p_fedapay_secret_key text default null,
  p_fedapay_public_key text default null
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
    tenant_id, fedapay_secret_key, fedapay_public_key, updated_at
  ) values (
    p_tenant,
    nullif(trim(p_fedapay_secret_key), ''),
    nullif(trim(p_fedapay_public_key), ''),
    now()
  )
  on conflict (tenant_id) do update set
    fedapay_secret_key = coalesce(nullif(trim(excluded.fedapay_secret_key), ''), tenant_payment_secrets.fedapay_secret_key),
    fedapay_public_key = coalesce(nullif(trim(excluded.fedapay_public_key), ''), tenant_payment_secrets.fedapay_public_key),
    updated_at = now();

  return true;
end
$function$;

revoke execute on function public.set_tenant_payment_secrets(uuid, text, text) from public, anon;
grant execute on function public.set_tenant_payment_secrets(uuid, text, text) to authenticated, service_role;

commit;

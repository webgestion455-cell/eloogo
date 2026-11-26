-- Remove the retired Stripe integration while preserving payment and accounting history.
-- The live tenant_payment_secrets table contains no rows; this migration removes only obsolete key columns/configuration.
DROP FUNCTION IF EXISTS public.set_tenant_payment_secrets(uuid, text, text, text, text);

ALTER TABLE public.tenant_payment_secrets
  DROP COLUMN IF EXISTS stripe_secret_key,
  DROP COLUMN IF EXISTS stripe_publishable_key;

UPDATE public.tenants
SET settings = COALESCE(settings, '{}'::jsonb)
  - 'direct_stripe_secret_key'
  - 'direct_stripe_publishable_key'
WHERE settings ?| ARRAY['direct_stripe_secret_key', 'direct_stripe_publishable_key'];

UPDATE public.platform_settings
SET payment_methods = COALESCE(payment_methods, '{}'::jsonb) - 'stripe',
    updated_at = now()
WHERE payment_methods ? 'stripe';

CREATE OR REPLACE FUNCTION public.set_tenant_payment_secrets(
  p_tenant uuid,
  p_fedapay_secret_key text DEFAULT NULL,
  p_fedapay_public_key text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_tenant_permission(p_tenant, 'settings.manage') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.tenant_payment_secrets (
    tenant_id, fedapay_secret_key, fedapay_public_key, updated_at
  ) VALUES (
    p_tenant,
    NULLIF(trim(p_fedapay_secret_key), ''),
    NULLIF(trim(p_fedapay_public_key), ''),
    now()
  )
  ON CONFLICT (tenant_id) DO UPDATE SET
    fedapay_secret_key = COALESCE(NULLIF(trim(EXCLUDED.fedapay_secret_key), ''), tenant_payment_secrets.fedapay_secret_key),
    fedapay_public_key = COALESCE(NULLIF(trim(EXCLUDED.fedapay_public_key), ''), tenant_payment_secrets.fedapay_public_key),
    updated_at = now();

  RETURN true;
END
$function$;

REVOKE EXECUTE ON FUNCTION public.set_tenant_payment_secrets(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_tenant_payment_secrets(uuid, text, text) TO authenticated, service_role;

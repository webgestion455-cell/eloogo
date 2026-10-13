CREATE TABLE IF NOT EXISTS public.tenant_payment_secrets (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  fedapay_secret_key text,
  fedapay_public_key text,
  stripe_secret_key text,
  stripe_publishable_key text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tenant_payment_secrets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tenant_payment_secrets FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.tenant_payment_secrets TO service_role;

-- Move any existing merchant keys out of the broadly readable tenant settings JSON.
INSERT INTO public.tenant_payment_secrets
  (tenant_id, fedapay_secret_key, fedapay_public_key, stripe_secret_key, stripe_publishable_key)
SELECT id,
  NULLIF(settings->>'direct_fedapay_secret_key', ''),
  NULLIF(settings->>'direct_fedapay_public_key', ''),
  NULLIF(settings->>'direct_stripe_secret_key', ''),
  NULLIF(settings->>'direct_stripe_publishable_key', '')
FROM public.tenants
WHERE settings ?| ARRAY[
  'direct_fedapay_secret_key',
  'direct_fedapay_public_key',
  'direct_stripe_secret_key',
  'direct_stripe_publishable_key'
]
ON CONFLICT (tenant_id) DO UPDATE SET
  fedapay_secret_key = COALESCE(EXCLUDED.fedapay_secret_key, tenant_payment_secrets.fedapay_secret_key),
  fedapay_public_key = COALESCE(EXCLUDED.fedapay_public_key, tenant_payment_secrets.fedapay_public_key),
  stripe_secret_key = COALESCE(EXCLUDED.stripe_secret_key, tenant_payment_secrets.stripe_secret_key),
  stripe_publishable_key = COALESCE(EXCLUDED.stripe_publishable_key, tenant_payment_secrets.stripe_publishable_key),
  updated_at = now();

UPDATE public.tenants
SET settings = COALESCE(settings, '{}'::jsonb)
  - 'direct_fedapay_secret_key'
  - 'direct_fedapay_public_key'
  - 'direct_stripe_secret_key'
  - 'direct_stripe_publishable_key'
WHERE settings ?| ARRAY[
  'direct_fedapay_secret_key',
  'direct_fedapay_public_key',
  'direct_stripe_secret_key',
  'direct_stripe_publishable_key'
];

CREATE OR REPLACE FUNCTION public.set_tenant_payment_secrets(
  p_tenant uuid,
  p_fedapay_secret_key text DEFAULT NULL,
  p_fedapay_public_key text DEFAULT NULL,
  p_stripe_secret_key text DEFAULT NULL,
  p_stripe_publishable_key text DEFAULT NULL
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
    tenant_id, fedapay_secret_key, fedapay_public_key, stripe_secret_key, stripe_publishable_key, updated_at
  ) VALUES (
    p_tenant,
    NULLIF(trim(p_fedapay_secret_key), ''),
    NULLIF(trim(p_fedapay_public_key), ''),
    NULLIF(trim(p_stripe_secret_key), ''),
    NULLIF(trim(p_stripe_publishable_key), ''),
    now()
  )
  ON CONFLICT (tenant_id) DO UPDATE SET
    fedapay_secret_key = COALESCE(NULLIF(trim(EXCLUDED.fedapay_secret_key), ''), tenant_payment_secrets.fedapay_secret_key),
    fedapay_public_key = COALESCE(NULLIF(trim(EXCLUDED.fedapay_public_key), ''), tenant_payment_secrets.fedapay_public_key),
    stripe_secret_key = COALESCE(NULLIF(trim(EXCLUDED.stripe_secret_key), ''), tenant_payment_secrets.stripe_secret_key),
    stripe_publishable_key = COALESCE(NULLIF(trim(EXCLUDED.stripe_publishable_key), ''), tenant_payment_secrets.stripe_publishable_key),
    updated_at = now();

  RETURN true;
END
$function$;

REVOKE EXECUTE ON FUNCTION public.set_tenant_payment_secrets(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_tenant_payment_secrets(uuid, text, text, text, text) TO authenticated, service_role;

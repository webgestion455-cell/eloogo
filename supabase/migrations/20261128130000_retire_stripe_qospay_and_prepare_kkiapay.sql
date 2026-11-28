-- Retire QOSPAY completely and enforce the approved provider set.
-- The six historical QOSPAY intents were all FAILED; no successful payment history is removed.
DROP TABLE IF EXISTS public.qospay_payment_intents;

UPDATE public.platform_settings
SET payment_methods = (COALESCE(payment_methods, '{}'::jsonb)
  - 'stripe' - 'card' - 'qospay' - 'qos_pay' - 'qospay_payment'),
    updated_at = now()
WHERE payment_methods ?| ARRAY['stripe','card','qospay','qos_pay','qospay_payment'];

UPDATE public.platform_settings
SET payment_methods = jsonb_set(COALESCE(payment_methods, '{}'::jsonb), '{kkiapay}', 'false'::jsonb, true),
    updated_at = now()
WHERE NOT (COALESCE(payment_methods, '{}'::jsonb) ? 'kkiapay');

UPDATE public.tenants
SET settings = COALESCE(settings, '{}'::jsonb)
  - 'stripe' - 'stripe_secret_key' - 'stripe_publishable_key'
  - 'direct_stripe_secret_key' - 'direct_stripe_publishable_key'
  - 'qospay' - 'qospay_secret_key' - 'qospay_public_key'
WHERE COALESCE(settings, '{}'::jsonb) ?| ARRAY['stripe','stripe_secret_key','stripe_publishable_key','direct_stripe_secret_key','direct_stripe_publishable_key','qospay','qospay_secret_key','qospay_public_key'];

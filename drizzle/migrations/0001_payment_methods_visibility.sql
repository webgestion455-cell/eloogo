ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS payment_methods jsonb NOT NULL DEFAULT '{"card": true, "paypal": true, "mobile_money": true}'::jsonb;
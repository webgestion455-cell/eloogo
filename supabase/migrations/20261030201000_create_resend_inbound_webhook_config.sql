-- Store the Resend signing secret in a table unavailable to anon/authenticated roles.
CREATE TABLE IF NOT EXISTS public.resend_webhook_config (
  id integer PRIMARY KEY CHECK (id = 1),
  signing_secret text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.resend_webhook_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.resend_webhook_config FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.resend_webhook_config TO service_role;

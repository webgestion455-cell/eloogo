ALTER TABLE public.domains
  ADD COLUMN IF NOT EXISTS provider text,
  ADD COLUMN IF NOT EXISTS provider_ref text,
  ADD COLUMN IF NOT EXISTS registered_at timestamptz,
  ADD COLUMN IF NOT EXISTS cost numeric,
  ADD COLUMN IF NOT EXISTS payment_ref text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS domains_payment_ref_key ON public.domains(payment_ref) WHERE payment_ref IS NOT NULL;
DROP TRIGGER IF EXISTS domains_touch ON public.domains;
CREATE TRIGGER domains_touch BEFORE UPDATE ON public.domains
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
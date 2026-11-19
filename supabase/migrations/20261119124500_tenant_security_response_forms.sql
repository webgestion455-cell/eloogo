CREATE TABLE IF NOT EXISTS public.tenant_email_security_responses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 case_id uuid NOT NULL UNIQUE REFERENCES public.tenant_email_security_cases(id) ON DELETE CASCADE,
 tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
 submitted_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
 answers jsonb NOT NULL DEFAULT '{}'::jsonb,
 supporting_url text,
 submitted_at timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tenant_email_security_responses_tenant_idx ON public.tenant_email_security_responses(tenant_id,submitted_at DESC);
ALTER TABLE public.tenant_email_security_responses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tenant_email_security_responses FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.tenant_email_security_responses TO service_role;
-- Tenant-owned email conversations with external customers. All reads/writes go through
-- authenticated server routes so the tenant membership check cannot be bypassed.
CREATE TABLE IF NOT EXISTS public.tenant_customer_email_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  customer_name text NOT NULL DEFAULT '',
  customer_email text NOT NULL,
  subject text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  last_message_preview text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tenant_customer_email_valid CHECK (length(customer_email) BETWEEN 3 AND 320 AND customer_email ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  CONSTRAINT tenant_customer_email_subject_length CHECK (length(subject) BETWEEN 1 AND 180)
);
CREATE INDEX IF NOT EXISTS tenant_customer_email_conversations_tenant_last_idx
  ON public.tenant_customer_email_conversations(tenant_id, last_message_at DESC);
CREATE TABLE IF NOT EXISTS public.tenant_customer_email_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.tenant_customer_email_conversations(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  sender_type text NOT NULL CHECK (sender_type IN ('business','customer')),
  sender_name text NOT NULL,
  sender_avatar_url text,
  sender_signature text,
  body_html text NOT NULL DEFAULT '',
  body_text text NOT NULL DEFAULT '',
  delivery_status text NOT NULL DEFAULT 'received' CHECK (delivery_status IN ('pending','sent','received','failed')),
  resend_email_id text UNIQUE,
  delivery_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tenant_customer_email_message_body CHECK (length(body_html) <= 18000 AND length(body_text) <= 18000)
);
CREATE INDEX IF NOT EXISTS tenant_customer_email_messages_thread_idx
  ON public.tenant_customer_email_messages(tenant_id, conversation_id, created_at ASC);
ALTER TABLE public.tenant_customer_email_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_customer_email_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tenant_customer_email_conversations FROM anon, authenticated;
REVOKE ALL ON public.tenant_customer_email_messages FROM anon, authenticated;
GRANT ALL ON public.tenant_customer_email_conversations TO service_role;
GRANT ALL ON public.tenant_customer_email_messages TO service_role;

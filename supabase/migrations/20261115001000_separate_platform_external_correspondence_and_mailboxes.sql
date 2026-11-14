ALTER TABLE public.platform_customer_email_conversations
  ADD COLUMN IF NOT EXISTS conversation_type text NOT NULL DEFAULT 'external';

UPDATE public.platform_customer_email_conversations
SET conversation_type = CASE
  WHEN created_by IS NULL THEN 'mailbox'
  ELSE 'external'
END
WHERE conversation_type IS NULL OR conversation_type = 'external';

ALTER TABLE public.platform_customer_email_conversations
  DROP CONSTRAINT IF EXISTS platform_customer_email_conversations_conversation_type_check;

ALTER TABLE public.platform_customer_email_conversations
  ADD CONSTRAINT platform_customer_email_conversations_conversation_type_check
  CHECK (conversation_type IN ('external','mailbox'));

CREATE INDEX IF NOT EXISTS idx_platform_customer_email_conversations_type_last_message
  ON public.platform_customer_email_conversations (conversation_type, last_message_at DESC);
-- Inbound email replies are external senders, not authenticated platform users.
-- Keep author_id nullable so the original customer email can be represented honestly.
ALTER TABLE public.contact_message_replies
  ALTER COLUMN author_id DROP NOT NULL;

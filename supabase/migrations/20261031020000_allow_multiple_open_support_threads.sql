-- Allow multiple active support conversations per tenant. The UI already lists and opens
-- conversations independently; a partial unique index prevented legitimate new threads.
DROP INDEX IF EXISTS public.eloogo_support_one_open_thread_per_tenant;
CREATE INDEX IF NOT EXISTS eloogo_support_conversations_tenant_status_recent_idx
  ON public.eloogo_support_conversations (tenant_id, status, last_message_at DESC);

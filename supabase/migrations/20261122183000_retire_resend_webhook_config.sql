-- The old provider-specific webhook configuration is no longer used.
-- Inbound parsing is handled by Cloudflare Email Routing with ELOOGO_INBOUND_SECRET.
drop table if exists public.resend_webhook_config;

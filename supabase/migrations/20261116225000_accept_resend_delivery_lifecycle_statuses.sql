-- Persist the full delivery lifecycle emitted by the Resend webhook.
-- These are provider event states, not permission changes.
alter table public.tenant_customer_email_messages
  drop constraint if exists tenant_customer_email_messages_delivery_status_check;
alter table public.tenant_customer_email_messages
  add constraint tenant_customer_email_messages_delivery_status_check
  check (delivery_status = any (array[
    'pending','sent','delivered','delayed','bounced','failed','complained','suppressed','received'
  ]::text[]));

alter table public.platform_customer_email_messages
  drop constraint if exists platform_customer_email_messages_delivery_status_check;
alter table public.platform_customer_email_messages
  add constraint platform_customer_email_messages_delivery_status_check
  check (delivery_status = any (array[
    'pending','sent','delivered','delayed','bounced','failed','complained','suppressed','received'
  ]::text[]));

# ElooGo email delivery

## Outbound email

All transactional, notification, invitation, and customer emails use the centralized server-side gateway in `src/lib/email-delivery.server.ts`.

Provider order:

1. Brevo
2. Gmail API using the configured OAuth refresh token
3. Sendpository

An explicit provider rejection or missing provider configuration advances to the next provider. If a send request ends with an ambiguous network outcome, failover stops to avoid duplicate OTPs or notifications.

Application server functions and routes must call `sendEmail`; they must never call a provider HTTP endpoint directly. Supabase Edge Functions that need to send mail use the authenticated `/api/internal/email-relay` endpoint.

## Inbound email

All inbound mail for `eloogo.app` is received by Cloudflare Email Routing and delivered to the dedicated Worker source at `cloudflare/email-routing-worker.js`. That Worker forwards the original RFC 822 message and the envelope sender/recipient to `/api/webhooks/cloudflare-email`.

The application parses MIME content, validates the shared `CLOUDFLARE_EMAIL_ROUTING_SECRET`, stores supported attachments in Supabase Storage, and routes replies into the existing ElooGo support, platform, and tenant conversations. No third-party inbound email API or provider webhook is used.

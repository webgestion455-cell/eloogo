# ElooGo transactional email gateway

## Active provider

Brevo is the only active transactional email provider. Amazon SES is not configured or used in this deployment.

The Cloudflare Worker `eloogo` reads the `BREVO_API_KEY` secret and sends transactional messages through the Brevo HTTP API. Tenant senders use the authenticated `em.eloogo.app` domain.

## Cloudflare variables

Required Worker settings:

- `BREVO_API_KEY` — secret
- `EMAIL_PROVIDER_WEBHOOK_SECRET` — secret
- `EMAIL_PRIMARY_PROVIDER` — `brevo` (informational)

Do not remove the existing Sendpository secrets until the inbound Email Routing path has been independently verified. The legacy inbound handler remains available.

## Delivery webhook

After the Worker build and production smoke test succeed, create a Brevo webhook:

- URL: `https://eloogo.app/api/webhooks/email-provider`
- Authentication: no authentication
- Custom header: `x-eloogo-webhook-secret`
- Header value: the exact `EMAIL_PROVIDER_WEBHOOK_SECRET` Worker secret
- Category: Transactional email
- Delivery: send one at a time

Enable the delivery events Sent, Delivered, Deferred, Soft Bounce, Hard Bounce, Blocked, Spam, Invalid Email and Error. Do not enable open/click tracking events for this endpoint.

The receiver validates the custom secret header and updates ElooGo delivery status records. Do not activate the webhook before this route is deployed.

## Temporary delivery failures

Transient Brevo network, timeout, 408, 425, 429 and 5xx failures are placed in the Supabase `email_outbox` queue. The existing 15-minute Cloudflare Cron Trigger retries queued messages with bounded exponential backoff. Permanent 4xx errors (including 401/403) are not automatically retried.

## Deployment safety

The Cloudflare Workers Build command runs the frozen Bun install, Vitest suite and production build before `wrangler deploy`. Keep existing provider secrets and DNS records until Brevo sending, delivery events and inbound email routing have all been verified.

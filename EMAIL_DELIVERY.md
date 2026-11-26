# ElooGo outbound email delivery

All transactional and notification emails must use the centralized server-side gateway exported from `src/lib/resend-email.server.ts` (legacy export name retained for compatibility).

## Provider order

1. Brevo
2. Gmail API using the configured OAuth refresh token
3. Sendpository

An explicit provider rejection or missing provider configuration advances to the next provider. If the send request ends with an ambiguous network outcome, the gateway stops failover to avoid sending the same OTP or notification twice.

## Integration rule

Application server functions and routes must call `sendResendEmail` (the centralized gateway alias), never call a provider HTTP endpoint directly. Supabase Edge Functions that need to send mail must use the authenticated `/api/internal/email-relay` endpoint.

Resend's remaining integration is inbound-only; it must not be used for outbound delivery.

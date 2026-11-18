# ElooGo inbound email Worker

This Worker receives mail through Cloudflare Email Routing and forwards it to the ElooGo ingestion endpoint.

## Required configuration

- R2 bucket binding: `INBOUND_ARCHIVE` → `eloogo-inbound-archive`
- Variable: `INGEST_URL` → `https://eloogo.app/api/webhooks/cloudflare-inbound`
- Secret: `INGEST_SECRET` — must match the main `eloogo` Worker's `CLOUDFLARE_INBOUND_SECRET`
- Cron: every minute, to replay archived messages that could not be ingested immediately

Never commit the inbound secret. Configure it with `wrangler secret put INGEST_SECRET`.

Incoming MIME is durably archived in R2 before ingestion. Successful ingestion deletes the archive object; temporary failures remain queued and are retried by the scheduled handler.
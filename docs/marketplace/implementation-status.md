# ElooGo Marketplace v2 — implementation status

## Product boundary
This is the new, independent ElooGo Marketplace. Its canonical database namespace is `mp_*`. The existing ElooGo SaaS tenant, sector, billing and payment records are outside this Marketplace implementation and are not migrated or rewritten.

## Production database rollout
The following additive Marketplace migrations have been applied to Supabase project `oibvuplacrxpycqcfwmy`:
- Core Marketplace foundation, commerce/finance and country staging.
- Atomic seller/store creation, cart operations and product/variant/inventory creation.
- Bilingual category seed (10 categories).
- Private product media operations and secure signed URL access.
- Multi-seller checkout with seller-managed shipping rates and guest identity.
- Checkout rounding and FedaPay provider adapter.
- Signed payment settlement into a balanced idempotent ledger.
- Seller payout settlement, refund settlement and order receipt records.
- Pending-payment cancellation with stock restoration.
- Seller application workflow.

## Implemented in the branch

### Buyer experience
- Responsive public Marketplace landing page and catalogue.
- Search, category filters and dedicated category pages.
- Verified seller storefront pages.
- Product detail pages with signed image/video media.
- Favorites stored locally on the buyer device.
- Guest and authenticated cart access.
- Cart review/removal and checkout address form.
- Guest and authenticated order detail access, order history and tracking.
- Return request submission.
- ElooGo-issued printable payment receipt after confirmed payment.

### Seller experience
- Seller application submission while country onboarding is closed.
- Admin-reviewed application approval; actual seller account creation requires country onboarding to be explicitly enabled.
- Seller dashboard with products, variants, stock, orders and shipment status.
- Product creation and editing; edits to published products return to moderation.
- Private product image/video upload and short-lived signed URLs.
- Seller storefront profile editing.
- Country/currency-specific shipping rate management.
- Order confirmation, preparation, carrier/tracking entry and delivery confirmation.
- Seller payout requests based on available delivered-order ledger balances.

### Commerce and finance
- Atomic multi-seller order creation.
- Stock validation/decrement and stock restoration on signed payment failure/cancellation or admin cancellation.
- Category/country commission rules with integer minor-unit arithmetic and half-up rounding.
- FedaPay hosted checkout for the initial XOF country set (BJ, TG, CI, SN).
- Signed FedaPay approval webhook and atomic ledger settlement.
- Seller payable, platform commission, buyer payment and payout-clearing ledger entries with idempotency keys.
- Admin approval and reconciliation of seller payouts after the actual external transfer.
- Return review, refund records and ledger reconciliation after the actual external refund.
- ElooGo receipt record generated only after confirmed payment.

### Administration and controls
- Protected Marketplace admin API and dashboard.
- Seller application review and seller verification controls.
- Store and product moderation.
- Commission rate management by category and country.
- Country launch gates for catalogue, seller onboarding, payments, payouts, shipping and compliance.
- Pending order cancellation.
- Return/refund and payout review/reconciliation.
- Marketplace admin audit records.

## Production safety state verified
- All Marketplace tables have RLS enabled.
- Direct anon/authenticated table access to operational tables is revoked; privileged operations are server-side.
- Critical checkout, payment settlement, payout settlement, refund settlement and cancellation RPCs are executable by `service_role`, not anon/authenticated.
- 10 bilingual categories are seeded.
- No Marketplace products or seller accounts are currently present.
- No country has any launch gate enabled. Checkout, seller onboarding and live sales remain closed.
- No GitHub Actions workflow was launched.
- The production Cloudflare Worker has not been replaced.

## Operational limitations still requiring external verification
- FedaPay is currently implemented for XOF only. No payment can be accepted until the merchant credentials/webhook are validated and a country is explicitly opened.
- FedaPay refunds are reconciled after an operator performs the refund in the provider dashboard; the branch does not claim an automated provider refund API.
- Seller payouts are executed externally by an authorized operator; the provider transfer reference is then recorded to settle the ledger.
- Carrier handoff/tracking is seller-managed; no external carrier API integration has been verified.
- Receipt generation is implemented as an ElooGo receipt record and printable page. Transactional receipt email delivery is not part of this tranche.

## Verification and deployment
- Supabase migrations and production schema/access checks were performed.
- Unit/integration/E2E tests have not been run.
- TypeScript, lint and production build have not been run.
- The Cloudflare Worker bundle has not been built or deployed.
- The PR must remain draft until a reproducible production build and runtime checks pass. Do not upload a partial bundle to the existing `eloogo` Worker.

# ElooGo Marketplace — architecture and production release gates

Date: 2026-11-28
Status: **New Marketplace v2 database foundation deployed; application release remains in progress**

## Product architecture

ElooGo Marketplace is a new, independent commerce product using the dedicated `mp_*` schema and the `feature/eloogo-marketplace-foundation` branch.

Commercial decisions:
- Hybrid marketplace model.
- Seller access: both self-service and platform-assisted onboarding.
- Commission by category.
- Buyer checkout: registered account or guest.
- Seller-managed carrier model.
- French and English at launch, with staged international country activation.

## Production database rollout

Six additive Marketplace v2 migrations have been applied to the Supabase production project. The new schema is isolated under `mp_*`; its tables have RLS enabled and no direct anon/authenticated table read grants. Write RPC execution is restricted to `service_role`.

Country launch records are provisioned but disabled. Seller onboarding, checkout, payment, payout, shipping and compliance readiness are all false. The schema rollout did not activate the marketplace for buyers or sellers.

## Remaining production gates

1. Finish the buyer-facing Marketplace pages: discovery, search, category navigation, product details, stores, favorites, cart and checkout UX.
2. Finish seller workspace: onboarding, verification, store profile, product/variant/media management, inventory, orders, shipping and analytics.
3. Implement checkout quote and atomic multi-seller order creation. Revalidate prices, currency, stock, country and seller eligibility server-side; reserve inventory atomically; snapshot commission and item data.
4. Integrate the approved payment provider(s) behind a server-side adapter. Verify signed webhooks, idempotency, retries, status transitions, refunds and reconciliation. A browser redirect is never proof of payment.
5. Complete append-only ledger postings, seller payable balances, payout destination verification, payout processing and audit trail.
6. Complete seller-managed shipping rates, buyer addresses, shipment lifecycle, tracking, delivery proof, cancellations, returns and disputes.
7. Build Superadmin operations for country readiness, seller verification, category commissions, moderation, refunds, disputes and audit history.
8. Add abuse prevention, rate limits, observability, alerting, operational support and privacy controls.
9. Run unit, integration, security and end-to-end tests; run lint, TypeScript and production build; regenerate database types; verify Worker routes and bindings.

## Deployment rule

The database foundation is deployed, but the application Worker has not been built or deployed with these new Marketplace routes. Do not claim the Marketplace is live or open seller/buyer onboarding until all release gates are verified. Do not trigger GitHub Actions because the repository CI quota is exhausted. Preserve existing ElooGo tenant, payment and sector functionality.

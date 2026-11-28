# ElooGo Marketplace — implementation status

Last updated: 2026-11-28

## Committed on feature/eloogo-marketplace-foundation

- Domain contracts, category commission calculator, global staged launch policy.
- French/English initial message dictionary and currency formatting utilities.
- Isolated seller/store/catalogue/inventory/cart/order/payment/ledger/shipping/refund schema.
- Country launch and seller-onboarding gates are separate; sample countries are provisioned closed.
- Server-only published-catalogue read service exposed through a public read-only API route.
- Authenticated API routes for seller onboarding and seller product draft creation.
- Server-only seller onboarding using an atomic, service-role-only database RPC.
- Server-only product draft creation with verified ownership and category checks.
- Server-only cart item API for authenticated buyers and guests, with hashed guest session credentials, single active cart per buyer, currency consistency, product/seller eligibility checks and atomic item upserts.
- Cart read and item removal APIs scoped to the authenticated buyer or hashed guest session; prices are re-read from the database and totals use exact integer arithmetic.
- Atomic cart-item database RPC checks published product/store state and available inventory; no client-supplied prices are accepted.
- Atomic product creation creates a default variant and inventory row together, so newly created products can be stocked and added to carts.
- Atomic inventory reservation, retry idempotency (including concurrent first-attempt races via transaction advisory lock) and reservation finalization RPCs.
- Six uniquely versioned migrations after the repository's existing migration history, including atomic cart writes and product/variant/inventory creation.
- Tests authored for commission calculation, country readiness and currency formatting.

## Not yet production-ready

- The migration set has not been applied to Supabase.
- Tests, lint, TypeScript and production build have not been executed.
- Public marketplace routes and responsive UI have not yet been implemented.
- Checkout quote/commit flow and atomic parent-order/seller-order creation have not yet been implemented.
- Checkout orchestration, provider payment adapters and verified webhook processing remain outstanding.
- Ledger posting and payout settlement workflow remain outstanding.
- Carrier adapters, buyer address book, delivery pricing and proof of delivery remain outstanding.
- Audited admin APIs for country readiness, seller verification, product publication and disputes remain outstanding.
- Rate limiting, abuse controls, operational dashboards and end-to-end tests remain outstanding.
- Generated Supabase types need regeneration after schema review and migration application.

## Release policy

Do not enable a country for buyer checkout until payment collection, seller payouts,
shipping and compliance have each been tested and approved for that country.
Never deploy or apply migrations to production merely to make an incomplete UI visible.

## Critical architecture finding (2026-11-28)

The repository also contains an existing Marketplace implementation under the `marketplace_*` schema, including checkout/payment, guest orders, tracking, address book and moderation migrations. The new `mp_*` foundation is a separate model, not a compatible extension of those tables. A reviewed data migration, dual-write/cutover plan, payment continuity review and rollback procedure are required before the new model can replace or serve production Marketplace traffic. See [architecture-decision.md](./architecture-decision.md). Existing Marketplace data and payment flows must remain untouched until that gate is satisfied.

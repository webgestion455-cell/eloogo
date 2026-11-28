# ElooGo Marketplace — implementation status

Last updated: 2026-11-28

## New Marketplace foundation committed

Branch: `feature/eloogo-marketplace-foundation`

- Domain contracts, category commission calculator (basis points), staged international launch policy.
- French/English initial message dictionary and currency formatting utilities.
- Dedicated `mp_*` schema for sellers, stores, categories, products, variants, inventory, carts, orders, seller suborders, payment attempts, append-only ledger, shipments, tracking events and refunds.
- Country checkout and seller-onboarding readiness gates are separate.
- Public read-only catalogue API with bounded filters, bilingual category API and public product-detail API using immutable product IDs.
- Responsive public Marketplace landing/catalogue page with mobile search, category filters, product cards, stock-aware add-to-cart, and local saved-product actions.
- Product detail, cart review/removal, saved products and seller launch-information pages.
- Initial bilingual category taxonomy (10 categories) seeded in Supabase; commission rates intentionally remain unset until approved.
- Authenticated seller onboarding and seller product draft APIs.
- Atomic product creation creates default variant and inventory row.
- Authenticated and guest cart item APIs, hashed guest session credentials, buyer-scoped cart read/removal, database-sourced prices and exact integer totals.
- Atomic cart writes, inventory reservation and reservation finalization RPCs.
- Unit tests authored for commission calculation, country readiness and currency formatting.

## Supabase production database — applied

On 2026-11-28, the six Marketplace v2 foundation migrations plus the category seed migration were successfully applied to Supabase project `oibvuplacrxpycqcfwmy`:

1. `marketplace_v2_foundation`
2. `marketplace_v2_commerce_finance`
3. `marketplace_v2_country_staging`
4. `marketplace_v2_atomic_primitives`
5. `marketplace_v2_cart_atomic`
6. `marketplace_v2_product_atomic`
7. `marketplace_v2_seed_categories`

Post-migration verification confirmed the core tables and inventory-reservation table exist. RLS is enabled on all 20 `mp_*` tables. Anonymous and authenticated roles have no direct SELECT privilege on these tables. Marketplace write RPCs are executable by `service_role`, not by anon/authenticated.

All provisioned launch countries (BJ, CI, FR, GB, SN, TG, US) remain disabled for buyer checkout and seller onboarding; payment, payout, shipping and compliance readiness flags are false. No seller or buyer activation was performed.

## Not yet deployed / remaining implementation

- The application Worker bundle has not been built or deployed with the new Marketplace routes and pages.
- The first responsive public buyer pages are committed, but they are not yet built or deployed. The product detail image delivery pipeline and richer media presentation remain outstanding.
- Seller workspace and product management UI are not yet implemented.
- Checkout quote, atomic order creation and full order lifecycle are not yet implemented.
- Payment provider adapter, signed/idempotent webhook verification, refunds and reconciliation are not yet implemented.
- Ledger posting, seller payout workflow and dispute operations are not yet implemented.
- Seller-managed shipping rates, address book, delivery tracking, proof of delivery and returns are not yet implemented.
- Superadmin moderation, country readiness controls, seller verification and audit interfaces are not yet implemented.
- Supabase TypeScript types have been regenerated and committed. Tests, lint, TypeScript and production build have not been run; end-to-end tests remain outstanding.

## Release safety

The database foundation is deployed, but the Marketplace application is not live. Do not enable seller onboarding or checkout in any country until the full buyer/seller/admin flows, payment and payout controls, shipping, tests and production build have been completed and verified.

No GitHub Actions workflow was launched. No Cloudflare Worker production deployment was performed.

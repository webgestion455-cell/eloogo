# Marketplace architecture decision — migration and release gate

Date: 2026-11-28
Status: **Proposed release architecture; production migration blocked**

## Context

The repository already contains a legacy Marketplace implementation and transaction flow under the `marketplace_*` schema. Its migrations include public catalogue, cart, checkout, seller orders, manual payment, FedaPay, guest checkout, buyer orders, tracking, address book, moderation, and related hardening.

The current foundation branch also introduces a second, isolated transaction model under `mp_*`:
- `mp_products`, `mp_stores`, `mp_seller_accounts`
- `mp_carts`, `mp_orders`, `mp_seller_orders`, `mp_order_items`
- `mp_payment_attempts`, `mp_ledger_entries`, `mp_shipments`, `mp_refunds`
- new server APIs for catalogue, seller onboarding, product drafts and carts

These are not interchangeable tables. The current branch does not yet provide a verified data migration from the existing Marketplace tables to the `mp_*` model, nor a complete payment, shipping, refund and seller-payout cutover.

## Decision

Treat the `mp_*` model as a **new target architecture**, not as an already-live replacement.

Until a reviewed migration plan exists:
1. Do not route production buyers or sellers to the `mp_*` APIs.
2. Do not apply the new `mp_*` migrations to production merely to expose the new code.
3. Do not remove, rename, disable or mutate existing `marketplace_*` tables, checkout RPCs, payment methods, seller records, order history or tracking data.
4. Do not create a second public checkout/payment experience that competes with the existing one.
5. Keep country checkout and seller onboarding disabled until payment collection, seller settlement, delivery, compliance and support are verified for that country.

## Required cutover plan

Before production activation, deliver and review all of the following:

- **Data map:** map every existing seller, store, product, variant, inventory row, buyer, address, order, seller order, payment attempt, tracking event, refund, review and moderation record to the target model.
- **Reconciliation:** prove row counts, monetary totals, order references, inventory balances and seller payable balances reconcile before and after migration.
- **Compatibility window:** define whether old and new APIs coexist temporarily, how writes are prevented from diverging, and how rollback works.
- **Payment continuity:** verify existing payment methods and provider webhooks, idempotency, signatures, retries, refunds and reconciliation. Never trust browser redirects as proof of payment.
- **Seller settlement:** define the ledger posting and payout lifecycle, immutable audit trail, payout destination verification and dispute/chargeback handling.
- **Delivery:** define seller-carrier service areas, buyer delivery address validation, shipping quote ownership, tracking and proof of delivery.
- **Operations:** complete admin review queues, fraud/abuse controls, rate limits, audit logs, alerts and support procedures.
- **Quality gates:** run migration tests against a production-like copy, unit/integration/e2e tests, typecheck, lint and production build. Confirm rollback before release.

## Release status

This branch is not production-ready. The new v2 schema and APIs are committed as a foundation, but migrations have not been applied, tests/build have not been run, and no production deployment has been performed. This is an explicit safety gate, not a claim that the complete Marketplace has shipped.

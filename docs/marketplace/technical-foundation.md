# ElooGo Marketplace — technical foundation

## Product decisions

- Global product scope with staged country activation.
- Hybrid sellers: individuals, professionals and businesses.
- Commission revenue model, with category-specific basis-point rules.
- Buyer checkout supports authenticated and guest buyers.
- Shipping is seller-managed or partner-carrier managed; tracking is centralized.
- Initial locales: French and English.

## Isolation boundaries

Marketplace is a separate business domain. It must not reuse sector commerce tables,
tenant order flows, tenant payment settings, or existing seller/customer profiles as
Marketplace seller accounts. ElooGo identity may be linked through an explicit,
server-validated account mapping, but Marketplace authorization is independent.

The initial implementation uses the `src/modules/marketplace` domain boundary.
Persistent Marketplace data will use a dedicated PostgreSQL schema and server-side
access only. Do not expose this schema through the public Supabase Data API. All
writes must pass through authenticated server services or narrowly scoped RPCs.

## Transaction invariants

1. Amounts are integer minor units and always include an ISO 4217 currency.
2. Commission rules are versioned by effective date; the selected rate and computed
   amounts are snapshotted on each order item at checkout.
3. A parent buyer order may contain multiple seller suborders.
4. Payment confirmation is server-verified and idempotent.
5. Inventory reservation and checkout creation are atomic.
6. Refunds reverse the relevant ledger entries; financial history is append-only.
7. Seller payable balances are liabilities, not freely spendable platform funds.
8. Seller payouts must use a regulated provider flow that supports the target market.
9. Country checkout is disabled until payments, seller payouts, shipping and
   compliance readiness are all approved.
10. Guest order access uses short-lived, unguessable credentials and rate-limited
    verification; it does not expose order data by predictable order number.

## Runtime architecture

- Cloudflare Worker: public routing, server-side application services and provider
  adapters.
- Supabase PostgreSQL: transactional data, constraints and row-level authorization.
- Supabase Storage: private product media with controlled delivery.
- Provider adapters: payments, payouts, shipping carriers and notifications.
- French and English strings are maintained centrally; business logic never depends
  on translated labels.

## Delivery sequence

1. Read-only repository, Worker and database audit.
2. Marketplace domain contracts and isolated schema migrations.
3. Catalogue, seller onboarding, stores and inventory.
4. Cart, guest/authenticated checkout, orders and payments.
5. Commission ledger, refunds and compliant seller payouts.
6. Shipping, tracking, returns and disputes.
7. Admin operations, localization, monitoring and staged country activation.

## Release safeguards

- No GitHub Actions workflow is triggered.
- No production database migration is applied before review and isolated validation.
- No change to existing ElooGo payment providers or tenant billing.
- No destructive migration.
- No country is enabled for checkout merely because it appears in the country list.
- Production deployment requires successful local/manual checks and a verified Worker
  deployment version.

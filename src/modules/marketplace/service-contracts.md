# Marketplace service contracts

All files ending in `.service.server.ts` are server-only modules. They must never be imported by browser components or client bundles.

## Current service operations

### Catalogue
- `listMarketplaceProducts(filters)`: returns only published products from published stores and active, verified sellers.
- Filters are validated and bounded. Pagination is capped at 48 products per request.

### Seller onboarding
- `registerMarketplaceSeller(request, input)`: verifies the Supabase access token with `auth.getUser`, checks country activation, creates a new Marketplace seller account and draft store.
- Existing ElooGo customer or tenant records are not converted into Marketplace seller accounts.
- Seller onboarding starts in pending verification and inactive state.

### Product creation
- `createMarketplaceProduct(request, input)`: verifies the access token, confirms store ownership, checks seller verification and category activation, then creates a draft product.
- Products are never published directly by this operation.

## Security requirements before exposing routes

1. Use server route handlers only; never import server services into client components.
2. Apply per-user and per-IP rate limits to seller onboarding and product writes.
3. Validate request origin/CSRF for cookie-authenticated flows. The current service contract requires a bearer token.
4. Keep Supabase service-role credentials server-only.
5. Do not return provider payloads, tokens, guest order secrets, or internal moderation metadata.
6. Country readiness is required before checkout. Seller onboarding can be separately enabled by country policy.
7. Publish, suspend and verify actions must require an explicit moderator/admin permission and an audit event.
8. Add database transaction/RPC boundaries for multi-row writes before production traffic. The seller onboarding compensation path is a safety fallback, not a substitute for an atomic database transaction.
9. Do not activate live payments or payouts until provider account, country, currency, refund and compliance capabilities have been verified.

# ElooGo — Payment infrastructure v2

## Scope
This additive foundation introduces a central routing domain and a separate financial register for ElooGo-owned sales and merchant collections. Existing subscriptions, orders, domain records, Live credit purchases, invoices, ledger entries and historical provider events are not deleted or rewritten.

## Provider activation policy
All providers are created disabled and in test mode. Production routing requires explicit enablement, Cloudflare credentials, a confirmed active merchant account, and a confirmed country/method/currency route. Catalogue entries do not authorize collections.

Benin's default payer-country preference is QosPay, then KKiaPay. FedaPay is not selected by the default rule. Fallback is permitted only after the original attempt has been reconciled and a terminal no-debit result verified.

## Cloudflare Pages secrets to configure later
FedaPay: FEDAPAY_SECRET_KEY, FEDAPAY_WEBHOOK_SECRET, FEDAPAY_ENV.
KKiaPay: KKIAPAY_PUBLIC_KEY, KKIAPAY_PRIVATE_KEY, KKIAPAY_SECRET, KKIAPAY_WEBHOOK_SECRET, KKIAPAY_ENV.
QosPay Merchant API: QOSPAY_API_BASE_URL (default https://api.qosgateway.qosic.net/qospay), QOSPAY_CLIENT_KEY, QOSPAY_CLIENT_SECRET. Hosted Checkout requires the distinct QOSPAY_CHECKOUT_KEY; the Merchant API client key is never reused as a Checkout key. Request this key and confirmation of production activation from Qosic support.
Keep all secrets server-side. Never commit them, seed them in SQL, or expose them as VITE_* variables. Configure Cloudflare Pages > eloogo > Settings > Variables and Secrets, separately for Preview and Production.

## Webhook URLs to register only after the matching adapter is deployed
FedaPay: https://eloogo.app/api/public/fedapay-webhook
KKiaPay: https://eloogo.app/api/public/kkiapay-webhook
QosPay: https://eloogo.app/api/webhooks/qospay

The QosPay callback body is a notification only; confirm transaction status through the authenticated status API before fulfillment. KKiaPay webhook events carry an x-kkiapay-secret signature that must be verified against the configured hash.

## Commercial boundary
No shared platform merchant account may collect funds for merchants until the provider has explicitly authorized the SaaS/marketplace model and the merchant account/sub-account arrangement. Otherwise use merchant-owned accounts and direct settlement.

## Country coverage
Documented country availability and merchant account activation are separate facts. This migration intentionally enables no country, method, provider, merchant account or routing rule. No card brand, operator or settlement corridor is automatically enabled.

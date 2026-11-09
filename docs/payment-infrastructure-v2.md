# ElooGo — Payment infrastructure v2

## Scope
This additive foundation introduces a central routing domain and a separate financial register for ElooGo-owned sales and merchant collections. Existing subscriptions, orders, domain records, Live credit purchases, invoices, ledger entries and historical provider events are not deleted or rewritten.

## Provider activation policy
All providers are created disabled and in test mode. Production routing requires explicit enablement, Cloudflare credentials, a confirmed active merchant account, and a confirmed country/method/currency route. Catalogue entries do not authorize collections.

Benin's default payer-country preference is QosPay, then KKiaPay. FedaPay is excluded from all Benin routes. Fallback is permitted only after the original attempt has been reconciled and a terminal no-debit result verified.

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
ElooGo keeps the two existing company collection modes: (1) direct collection using the company's own provider credentials and payment settings already stored in its backoffice; (2) ElooGo platform collection using ElooGo's configured provider account, followed by payout requests through the existing ElooGo payout workflow. Company-level merchant-account onboarding or per-company merchant_payment_accounts records are not prerequisites for platform collection. Provider-specific contractual permissions for platform collection and payouts must still be respected and verified before enabling each provider.

## Country coverage
Documented country availability and ElooGo's global provider account activation are separate facts. This migration intentionally enables no country, method, provider or routing rule. No card brand, operator or settlement corridor is automatically enabled.


## International coverage matrix (2026-11-08)

The Superadmin country coverage console reads the live database catalogue, not a frontend country constant:
- `payment_country_catalog`: currently the eight West African markets evidenced by the three provider sources (BJ, BF, CI, GN, ML, NE, SN, TG), with local currency.
- `payment_countries`: distinct merchant country, payer country, settlement country and currency, plus independent merchant/payer/settlement evidence statuses.
- `payment_provider_country_capabilities`: provider capability dimensions (`merchant_registration`, `payer_collection`, `settlement`, `card_geography`, `method_support`) with source URL, notes, evidence state and activation flag.
- `provider_payment_methods`: country-specific methods and separate Visa/Mastercard entries. KKiaPay methods are stored as provider-wide evidence until a reliable per-country method matrix is supplied.

### Evidence captured
- FedaPay merchant registration: BJ, BF, CI, GN, ML, NE, SN, TG. Collection methods are country-specific; Guinea uses GNF and the other listed WAEMU markets use XOF. Visa and Mastercard worldwide acceptance is subject to FedaPay account coverage approval. ElooGo deliberately excludes FedaPay from Benin routing.
- KKiaPay current public website lists BJ, CI, TG, SN, NE and BF. Its older FAQ merchant-registration text lists only BJ, CI, TG and SN. Therefore NE and BF merchant eligibility is marked `needs_confirmation`; method-by-country and settlement are also not inferred from the general methods list.
- QOSPAY public Merchant API documents Benin (MTN, Moov, Celtiis) and Togo (Togocel, Moov Togo). The ElooGo QOSPAY merchant account has been confirmed Live by QOSIC; this does not establish a cross-border BJ-to-TG settlement corridor. Togo collection and settlement remain disabled pending account/corridor confirmation.
- Card acceptance is tracked separately by brand and remains disabled until account-specific activation and merchant settlement coverage are confirmed.

### Deliberately not inferred
Provider fees, transaction limits, settlement country, payout timing, cross-border settlement, exact KKiaPay country/method pairs, and card availability for the ElooGo merchant account are not established by the cited public sources. They remain `needs_confirmation`. A documented market does not automatically enable checkout.

### Official sources
- FedaPay supported merchant countries: https://support.fedapay.com/portal/en/kb/articles/fedapay-fonctionne-t-il-dans-mon-pays
- FedaPay country-specific methods: https://docs.fedapay.com/payment-methods/en/payment-methods-en
- KKiaPay current market list: https://kkiapay.me/
- KKiaPay merchant registration FAQ: https://kkiapay.me/faq/?lang=en
- QOSPAY Mobile Money collection endpoints: https://qosic.gitbook.io/qospay/api-documentation/paiement
- QOSPAY hosted card/mobile checkout: https://qosic.gitbook.io/qospay/checkout/carte

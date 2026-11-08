export type PaymentProviderId = "fedapay" | "kkiapay" | "qospay";
export type PaymentPurpose = "eloogo_subscription" | "eloogo_live_credits" | "eloogo_domain" | "merchant_order" | "public_site";
export type PaymentMethodId = "mtn_momo" | "moov_money" | "celtiis_cash" | "orange_money" | "wave" | "free_money" | "tmoney" | "visa" | "mastercard";
export type PaymentEnvironment = "test" | "live";
export type PaymentAccountStatus = "not_configured" | "pending_verification" | "active" | "suspended";
export type ProviderRouteCandidate = {
  provider: PaymentProviderId; enabled: boolean; environment: PaymentEnvironment;
  accountStatus: PaymentAccountStatus; priority: number; supportedPurposes: PaymentPurpose[];
  supportedMethods: PaymentMethodId[]; supportedCurrencies: string[];
  supportedMerchantCountries: string[]; supportedPayerCountries: string[];
  maintenance?: boolean; confirmedMethods?: PaymentMethodId[];
};
export type PaymentRouteRequest = {
  merchantCountry: string; payerCountry: string; currency: string; purpose: PaymentPurpose;
  method: PaymentMethodId; providerOverride?: PaymentProviderId | null;
};
export type PaymentRouteDecision =
  | { status: "routable"; primary: PaymentProviderId; fallbacks: PaymentProviderId[]; reason: string }
  | { status: "unavailable"; reason: string };

/** Normalize country codes and localized country names before applying payment rules. */
export function normalizePaymentCountry(value: string): string {
  const normalized = value.trim().normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").replace(/[^a-z]/gi, "").toUpperCase();
  const aliases: Record<string, string> = {
    BENIN: "BJ", BJ: "BJ", COTEDIVOIRE: "CI", IVORYCOAST: "CI", CI: "CI",
    TOGO: "TG", TG: "TG", CAMEROUN: "CM", CAMEROON: "CM", CM: "CM",
    PAYSBAS: "NL", NETHERLANDS: "NL", NL: "NL", SENEGAL: "SN", SN: "SN",
    BURKINAFASO: "BF", BF: "BF", MALI: "ML", ML: "ML", NIGER: "NE", NE: "NE",
    GUINEE: "GN", GUINEACONAKRY: "GN", GN: "GN", FRANCE: "FR", FR: "FR",
    ALLEMAGNE: "DE", GERMANY: "DE", DE: "DE", INDE: "IN", INDIA: "IN", IN: "IN",
  };
  return aliases[normalized] ?? (/^[A-Z]{2}$/.test(normalized) ? normalized : "");
}
const normalizeCountry = normalizePaymentCountry;
const normalizeCurrency = (value: string) => value.trim().toUpperCase();
export const DEFAULT_COUNTRY_ROUTING: Record<string, PaymentProviderId[]> = { BJ: ["qospay", "kkiapay"] };

export function resolvePaymentRoute(request: PaymentRouteRequest, providers: ProviderRouteCandidate[],
  countryPriorities: Record<string, PaymentProviderId[]> = DEFAULT_COUNTRY_ROUTING): PaymentRouteDecision {
  const merchantCountry = normalizeCountry(request.merchantCountry);
  const payerCountry = normalizeCountry(request.payerCountry);
  const currency = normalizeCurrency(request.currency);
  if (!merchantCountry || !payerCountry || !currency) return { status: "unavailable", reason: "Pays du marchand, pays du payeur et devise obligatoires." };
  // A Beninese merchant or payer must never be routed through FedaPay.
  const beninInvolved = merchantCountry === "BJ" || payerCountry === "BJ";
  const countryRule = payerCountry === "BJ"
    ? (countryPriorities["BJ"] ?? DEFAULT_COUNTRY_ROUTING["BJ"])
    : merchantCountry === "BJ"
      ? (countryPriorities["BJ"] ?? DEFAULT_COUNTRY_ROUTING["BJ"])
      : countryPriorities[payerCountry];
  const ordered: PaymentProviderId[] = countryRule?.length ? countryRule : ["fedapay", "kkiapay", "qospay"];
  const requestedOrder = request.providerOverride ? [request.providerOverride] : ordered;
  const candidates = providers.filter((provider) => (!beninInvolved || provider.provider !== "fedapay") && provider.enabled && !provider.maintenance
    && provider.accountStatus === "active" && provider.supportedPurposes.includes(request.purpose)
    && provider.supportedMethods.includes(request.method)
    && (!provider.confirmedMethods || provider.confirmedMethods.includes(request.method))
    && provider.supportedCurrencies.some((value) => normalizeCurrency(value) === currency)
    && provider.supportedMerchantCountries.some((value) => normalizeCountry(value) === merchantCountry)
    && provider.supportedPayerCountries.some((value) => normalizeCountry(value) === payerCountry));
  const byId = new Map(candidates.map((candidate) => [candidate.provider, candidate]));
  const ranked = requestedOrder.map((id, index) => ({ id, index, priority: byId.get(id)?.priority ?? Number.MAX_SAFE_INTEGER }))
    .filter((item) => byId.has(item.id))
    .sort((a, b) => a.index - b.index || a.priority - b.priority).map((item) => item.id);
  if (!ranked.length) return { status: "unavailable", reason: "Aucun prestataire actif, autorisé et confirmé pour cette combinaison pays, devise et moyen de paiement." };
  return { status: "routable", primary: ranked[0]!, fallbacks: ranked.slice(1),
    reason: countryRule ? "Règle de priorité configurée pour le pays du payeur." : "Priorité générale des prestataires éligibles." };
}

/** A timeout, pending or unknown result is never enough to trigger a second debit. */
export function isSafeToFailover(status: string, verifiedNoDebit: boolean): boolean {
  return verifiedNoDebit && ["failed", "declined", "cancelled", "canceled", "expired"].includes(status.trim().toLowerCase());
}
export function isProviderReadyForLivePayments(provider: Pick<ProviderRouteCandidate, "enabled" | "environment" | "accountStatus" | "maintenance">): boolean {
  return provider.enabled && provider.environment === "live" && provider.accountStatus === "active" && !provider.maintenance;
}

import { describe, expect, it } from "vitest";
import { isSafeToFailover, isProviderReadyForLivePayments, normalizePaymentCountry, resolvePaymentRoute, type ProviderRouteCandidate } from "./payment-routing";
const base = (provider: ProviderRouteCandidate["provider"], priority: number): ProviderRouteCandidate => ({
  provider, enabled: true, environment: "live", accountStatus: "active", priority,
  supportedPurposes: ["eloogo_subscription","eloogo_live_credits","eloogo_domain","merchant_order","public_site"],
  supportedMethods: ["mtn_momo","moov_money","celtiis_cash","visa","mastercard"],
  supportedCurrencies: ["XOF"], supportedMerchantCountries: ["BJ","CI","TG"], supportedPayerCountries: ["BJ","CI","TG"],
  confirmedMethods: ["mtn_momo","moov_money","celtiis_cash","visa","mastercard"],
});
describe("central payment routing", () => {
  it("normalizes localized country names used by tenant profiles", () => {
    expect(normalizePaymentCountry("Bénin")).toBe("BJ");
    expect(normalizePaymentCountry("Côte d'Ivoire")).toBe("CI");
    expect(normalizePaymentCountry("Cameroun")).toBe("CM");
    expect(normalizePaymentCountry("Togo")).toBe("TG");
  });
  it("applies Benin routing to the localized tenant country name", () => {
    expect(resolvePaymentRoute({merchantCountry:"Bénin",payerCountry:"Bénin",currency:"XOF",purpose:"merchant_order",method:"mtn_momo"},
      [base("fedapay",1),base("kkiapay",2),base("qospay",3)])).toMatchObject({status:"routable",primary:"qospay",fallbacks:["kkiapay"]});
  });
  it("prioritizes QosPay then KKiaPay in Benin and excludes FedaPay by default", () => {
    expect(resolvePaymentRoute({merchantCountry:"BJ",payerCountry:"BJ",currency:"XOF",purpose:"merchant_order",method:"mtn_momo"},
      [base("fedapay",1),base("kkiapay",2),base("qospay",3)])).toMatchObject({status:"routable",primary:"qospay",fallbacks:["kkiapay"]});
  });
  it("excludes FedaPay when the merchant is in Benin even if the payer is abroad", () => {
    expect(resolvePaymentRoute({merchantCountry:"BJ",payerCountry:"CI",currency:"XOF",purpose:"merchant_order",method:"mtn_momo"},
      [base("fedapay",1),base("kkiapay",2),base("qospay",3)])).toMatchObject({status:"routable",primary:"qospay",fallbacks:["kkiapay"]});
  });
  it("excludes FedaPay when the payer is in Benin even if the merchant is abroad", () => {
    expect(resolvePaymentRoute({merchantCountry:"CI",payerCountry:"BJ",currency:"XOF",purpose:"merchant_order",method:"mtn_momo"},
      [base("fedapay",1),base("kkiapay",2),base("qospay",3)])).toMatchObject({status:"routable",primary:"qospay",fallbacks:["kkiapay"]});
  });
  it("rejects an explicit FedaPay override when Benin is involved", () => {
    expect(resolvePaymentRoute({merchantCountry:"BJ",payerCountry:"CI",currency:"XOF",purpose:"merchant_order",method:"mtn_momo",providerOverride:"fedapay"},
      [base("fedapay",1),base("kkiapay",2),base("qospay",3)]).status).toBe("unavailable");
  });
  it("does not route an account awaiting provider verification", () => {
    const p=base("qospay",1); p.accountStatus="pending_verification";
    expect(resolvePaymentRoute({merchantCountry:"BJ",payerCountry:"BJ",currency:"XOF",purpose:"eloogo_live_credits",method:"mtn_momo"},[p]).status).toBe("unavailable");
  });
  it("does not expose methods not confirmed for the provider", () => {
    const p=base("kkiapay",1); p.confirmedMethods=["moov_money"];
    expect(resolvePaymentRoute({merchantCountry:"BJ",payerCountry:"BJ",currency:"XOF",purpose:"merchant_order",method:"celtiis_cash"},[p]).status).toBe("unavailable");
  });
  it("checks both merchant and payer countries and currency", () => {
    expect(resolvePaymentRoute({merchantCountry:"CI",payerCountry:"BJ",currency:"XOF",purpose:"public_site",method:"visa"},[base("qospay",1)]).status).toBe("routable");
    expect(resolvePaymentRoute({merchantCountry:"BJ",payerCountry:"BJ",currency:"USD",purpose:"public_site",method:"visa"},[base("qospay",1)]).status).toBe("unavailable");
  });
  it("never fails over on pending, unknown or unverified failures", () => {
    expect(isSafeToFailover("pending",true)).toBe(false); expect(isSafeToFailover("unknown",true)).toBe(false);
    expect(isSafeToFailover("failed",false)).toBe(false); expect(isSafeToFailover("failed",true)).toBe(true);
  });
  it("requires live, enabled, active and non-maintenance accounts for production", () => {
    expect(isProviderReadyForLivePayments(base("qospay",1))).toBe(true);
    expect(isProviderReadyForLivePayments({...base("qospay",1),environment:"test"})).toBe(false);
  });
});

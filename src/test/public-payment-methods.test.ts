import { describe, expect, it } from "vitest";
import { resolvePublicPaymentMethods } from "@/lib/public-payment-methods";

const fullyConfigured = {
  requestedMethods: ["cash", "mobile_money", "card", "transfer"],
  collectionMode: "platform",
  platformVisible: { card: true, mobile_money: true },
  platformConfigured: { card: true, mobile_money: true },
  tenantConfigured: { card: true, mobile_money: true },
  hasBankDetails: true,
};

describe("resolvePublicPaymentMethods", () => {
  it("keeps only methods enabled by the business and ready to use", () => {
    expect(resolvePublicPaymentMethods(fullyConfigured)).toEqual([
      "cash", "mobile_money", "card", "transfer",
    ]);
  });

  it("never exposes a method disabled by the business", () => {
    expect(resolvePublicPaymentMethods({
      ...fullyConfigured,
      requestedMethods: ["cash", "card"],
    })).toEqual(["cash", "card"]);
  });

  it("hides online methods when platform credentials or visibility are missing", () => {
    expect(resolvePublicPaymentMethods({
      ...fullyConfigured,
      platformConfigured: { card: false, mobile_money: false },
      platformVisible: { card: false, mobile_money: false },
    })).toEqual(["cash", "transfer"]);
  });

  it("requires tenant credentials in direct-collection mode", () => {
    expect(resolvePublicPaymentMethods({
      ...fullyConfigured,
      collectionMode: "direct",
      tenantConfigured: { card: false, mobile_money: true },
    })).toEqual(["cash", "mobile_money", "transfer"]);
  });

  it("allows a configured manual Mobile Money number in direct mode without a gateway key", () => {
    expect(resolvePublicPaymentMethods({
      ...fullyConfigured,
      collectionMode: "direct",
      platformVisible: { card: false, mobile_money: false },
      platformConfigured: { card: false, mobile_money: false },
      tenantConfigured: { card: false, mobile_money: true },
      hasBankDetails: false,
    })).toEqual(["cash", "mobile_money"]);
  });

  it("does not tie direct merchant gateways to ElooGo platform visibility switches", () => {
    expect(resolvePublicPaymentMethods({
      ...fullyConfigured,
      collectionMode: "direct",
      platformVisible: { card: false, mobile_money: false },
      platformConfigured: { card: false, mobile_money: false },
      tenantConfigured: { card: true, mobile_money: true },
    })).toEqual(["cash", "mobile_money", "card", "transfer"]);
  });

  it("hides bank transfer when no public bank details exist", () => {
    expect(resolvePublicPaymentMethods({
      ...fullyConfigured,
      hasBankDetails: false,
    })).toEqual(["cash", "mobile_money", "card"]);
  });

  it("fails safely for missing or malformed method lists", () => {
    expect(resolvePublicPaymentMethods({
      ...fullyConfigured,
      requestedMethods: null,
    })).toEqual([]);
    expect(resolvePublicPaymentMethods({
      ...fullyConfigured,
      requestedMethods: ["cash", "bitcoin", null],
    })).toEqual(["cash"]);
  });
});

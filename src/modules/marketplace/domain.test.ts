import { describe, expect, it } from "vitest";
import {
  calculateMarketplaceCommission,
  isMarketplaceCountryOpen,
} from "./domain";

describe("Marketplace commission calculation", () => {
  it("calculates a category commission using integer minor units", () => {
    expect(calculateMarketplaceCommission({
      baseAmountMinor: 10_000,
      currency: "XOF",
      rule: { categoryId: "fashion", rateBps: 800, effectiveFrom: "2026-11-28T00:00:00Z" },
    })).toMatchObject({
      commissionAmountMinor: 800,
      sellerAmountBeforeExternalFeesMinor: 9_200,
      currency: "XOF",
      rateBps: 800,
    });
  });

  it("rounds half up without floating-point arithmetic", () => {
    const result = calculateMarketplaceCommission({
      baseAmountMinor: 1,
      currency: "EUR",
      rule: { categoryId: "other", rateBps: 5_000, effectiveFrom: "2026-11-28T00:00:00Z" },
    });
    expect(result.commissionAmountMinor).toBe(1);
  });

  it("rejects invalid rates and monetary values", () => {
    expect(() => calculateMarketplaceCommission({
      baseAmountMinor: -1,
      currency: "XOF",
      rule: { categoryId: "x", rateBps: 500, effectiveFrom: "2026-11-28T00:00:00Z" },
    })).toThrow(RangeError);
    expect(() => calculateMarketplaceCommission({
      baseAmountMinor: 100,
      currency: "XOF",
      rule: { categoryId: "x", rateBps: 10_001, effectiveFrom: "2026-11-28T00:00:00Z" },
    })).toThrow(RangeError);
  });
});

describe("Marketplace staged country activation", () => {
  it("keeps a country closed until every operational gate is ready", () => {
    expect(isMarketplaceCountryOpen({
      countryCode: "BJ",
      enabled: true,
      paymentsReady: true,
      sellerPayoutsReady: false,
      shippingReady: true,
      complianceReviewed: true,
    })).toBe(false);
  });

  it("opens a country only when all readiness gates pass", () => {
    expect(isMarketplaceCountryOpen({
      countryCode: "BJ",
      enabled: true,
      paymentsReady: true,
      sellerPayoutsReady: true,
      shippingReady: true,
      complianceReviewed: true,
    })).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { isDomainPaymentSufficient, toXof } from "@/lib/registrar.server";

describe("domain payment amount validation", () => {
  it("accepts a captured USD amount matching the current quote", () => {
    expect(isDomainPaymentSufficient(20, 1, 20, "USD")).toBe(true);
    expect(isDomainPaymentSufficient(20, 1, 19.99, "USD")).toBe(true);
    expect(isDomainPaymentSufficient(20, 1, 19.98, "USD")).toBe(false);
  });

  it("validates FedaPay in XOF rather than comparing XOF to USD", () => {
    expect(toXof(20)).toBe(12200);
    expect(isDomainPaymentSufficient(20, 1, 12200, "XOF")).toBe(true);
    expect(isDomainPaymentSufficient(20, 1, 12100, "XOF")).toBe(false);
  });

  it("rejects missing, non-positive and invalid-duration payments", () => {
    expect(isDomainPaymentSufficient(20, 1, null, "USD")).toBe(false);
    expect(isDomainPaymentSufficient(20, 1, 0, "USD")).toBe(false);
    expect(isDomainPaymentSufficient(20, 0, 20, "USD")).toBe(false);
    expect(isDomainPaymentSufficient(Number.NaN, 1, 20, "USD")).toBe(false);
  });
});

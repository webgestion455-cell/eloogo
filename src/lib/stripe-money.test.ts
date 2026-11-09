import { describe, expect, it } from "vitest";
import { fromStripeMinorUnits, toStripeMinorUnits } from "./stripe-money";

describe("Stripe currency amount conversion", () => {
  it("uses whole units for zero-decimal currencies such as XOF", () => {
    expect(toStripeMinorUnits(4900, "XOF")).toBe(4900);
    expect(fromStripeMinorUnits(14900, "XOF")).toBe(14900);
  });

  it("uses cents for two-decimal currencies", () => {
    expect(toStripeMinorUnits(12, "EUR")).toBe(1200);
    expect(fromStripeMinorUnits(1234, "eur")).toBe(12.34);
  });

  it("rejects invalid amounts", () => {
    expect(() => toStripeMinorUnits(Number.NaN, "EUR")).toThrow("invalid_amount");
    expect(() => toStripeMinorUnits(-1, "EUR")).toThrow("invalid_amount");
  });
});

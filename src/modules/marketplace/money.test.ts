import { describe, expect, it } from "vitest";
import { createMarketplaceMoney, formatMarketplaceMoney } from "./money";
describe("Marketplace money", () => {
  it("rejects floating point amounts and malformed currencies", () => {
    expect(() => createMarketplaceMoney(1.5, "EUR")).toThrow(RangeError);
    expect(() => createMarketplaceMoney(100, "EURO")).toThrow(TypeError);
  });
  it("formats currencies using their own minor-unit exponent", () => {
    expect(formatMarketplaceMoney({ amountMinor: 1234, currency: "EUR" }, "fr-FR")).toContain("12,34");
    expect(formatMarketplaceMoney({ amountMinor: 1234, currency: "XOF" }, "fr-FR")).toContain("1 234");
  });
});

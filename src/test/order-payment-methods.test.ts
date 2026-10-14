import { describe, expect, it } from "vitest";
import { resolveAvailableOrderPaymentMethods } from "@/lib/order-payment-methods";

describe("available checkout payment methods", () => {
  it("never invents payment methods when the tenant configuration is empty", () => {
    expect(resolveAvailableOrderPaymentMethods([], "XOF", { card: true, mobile_money: true })).toEqual([]);
    expect(resolveAvailableOrderPaymentMethods(null, "XOF", { card: true, mobile_money: true })).toEqual([]);
  });

  it("hides card and Mobile Money when their providers are not configured", () => {
    expect(resolveAvailableOrderPaymentMethods(
      ["cash", "card", "mobile_money", "transfer"],
      "XOF",
      { card: false, mobile_money: false },
    )).toEqual(["cash", "transfer"]);
  });

  it("does not offer FedaPay Mobile Money for non-XOF orders", () => {
    expect(resolveAvailableOrderPaymentMethods(
      ["mobile_money", "card"],
      "EUR",
      { card: true, mobile_money: true },
    )).toEqual(["card"]);
  });

  it("filters invalid and duplicate methods", () => {
    expect(resolveAvailableOrderPaymentMethods(
      ["cash", "cash", "wire", null, "card"],
      "XOF",
      { card: true, mobile_money: false },
    )).toEqual(["cash", "card"]);
  });
});

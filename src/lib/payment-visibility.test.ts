import { describe, expect, it } from "vitest";
import { resolveVisibleMethods } from "./payment-visibility.server";

describe("payment method visibility", () => {
  it("hides all payment methods when no configuration exists", () => {
    expect(resolveVisibleMethods(null)).toEqual({
      card: false, paypal: false, mobile_money: false, fedapay: false,
    });
  });

  it("keeps provider flags independently controllable", () => {
    expect(resolveVisibleMethods({
      card: false, paypal: true, mobile_money: true,
    })).toEqual({
      card: false, paypal: true, mobile_money: true, fedapay: true,
    });
  });

  it("treats malformed configuration as defaults rather than trusting arbitrary values", () => {
    expect(resolveVisibleMethods(["card", false])).toEqual({
      card: false, paypal: false, mobile_money: false, fedapay: false,
    });
    expect(resolveVisibleMethods({ card: "false", paypal: 0, mobile_money: null })).toEqual({
      card: false, paypal: false, mobile_money: false, fedapay: false,
    });
  });
});

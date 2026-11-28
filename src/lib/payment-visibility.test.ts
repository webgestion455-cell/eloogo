import { describe, expect, it } from "vitest";
import { resolveVisibleMethods } from "./payment-visibility.server";

describe("payment method visibility", () => {
  it("hides providers when no configuration exists", () => {
    expect(resolveVisibleMethods(null)).toEqual({
      card: false, paypal: false, mobile_money: false, fedapay: false, kkiapay: false,
    });
  });

  it("keeps FedaPay and PayPal independent and supports KKiaPay", () => {
    expect(resolveVisibleMethods({ paypal: true, fedapay: true, kkiapay: true })).toEqual({
      card: false, paypal: true, mobile_money: false, fedapay: true, kkiapay: true,
    });
  });

  it("keeps legacy FedaPay mobile-money setting compatible", () => {
    expect(resolveVisibleMethods({ mobile_money: true })).toEqual({
      card: false, paypal: false, mobile_money: true, fedapay: true, kkiapay: false,
    });
  });

  it("treats malformed configuration as disabled", () => {
    expect(resolveVisibleMethods(["paypal", true])).toEqual({
      card: false, paypal: false, mobile_money: false, fedapay: false, kkiapay: false,
    });
    expect(resolveVisibleMethods({ paypal: 1, mobile_money: null, kkiapay: "true" })).toEqual({
      card: false, paypal: false, mobile_money: false, fedapay: false, kkiapay: false,
    });
  });
});

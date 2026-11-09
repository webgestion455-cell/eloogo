import { describe, expect, it } from "vitest";
import { resolveVisibleMethods } from "./payment-visibility.server";

describe("payment method visibility", () => {
  it("preserves the legacy defaults when no configuration exists", () => {
    expect(resolveVisibleMethods(null)).toEqual({
      card: true,
      paypal: true,
      mobile_money: true,
    });
  });

  it("never turns an explicitly disabled method back on", () => {
    expect(resolveVisibleMethods({
      card: false,
      paypal: true,
      mobile_money: false,
    })).toEqual({
      card: false,
      paypal: true,
      mobile_money: false,
    });
  });

  it("treats malformed configuration as defaults rather than trusting arbitrary values", () => {
    expect(resolveVisibleMethods(["card", false])).toEqual({
      card: true,
      paypal: true,
      mobile_money: true,
    });
    expect(resolveVisibleMethods({ card: "false", paypal: 0, mobile_money: null })).toEqual({
      card: true,
      paypal: true,
      mobile_money: true,
    });
  });
});

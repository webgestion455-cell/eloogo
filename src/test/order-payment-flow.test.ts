import { describe, expect, it } from "vitest";
import { orderNeedsPaymentConfirmation, resolveOrderPaymentFlow } from "@/modules/orders/payment-flow";

describe("order payment flows", () => {
  it("keeps cash orders independent of online payment states", () => {
    expect(resolveOrderPaymentFlow({ payment_method: "cash", payment_status: "unpaid" })).toBe("cash");
    expect(orderNeedsPaymentConfirmation({ payment_method: "cash", payment_status: "unpaid", status: "received" })).toBe(false);
  });

  it("requires manual confirmation for bank transfer and direct mobile money", () => {
    expect(resolveOrderPaymentFlow({ payment_method: "transfer", payment_status: "unpaid" })).toBe("manual");
    expect(resolveOrderPaymentFlow({ payment_method: "mobile_money", payment_mode: "direct", payment_status: "unpaid" })).toBe("manual");
    expect(orderNeedsPaymentConfirmation({ payment_method: "transfer", payment_status: "unpaid", status: "received" })).toBe(true);
  });

  it("never treats provider-backed payments as manual", () => {
    expect(resolveOrderPaymentFlow({ payment_method: "mobile_money", payment_reference: "fedapay_123", payment_status: "pending" })).toBe("online");
    expect(resolveOrderPaymentFlow({ payment_method: "card", payment_mode: "direct", payment_status: "failed" })).toBe("online");
    expect(orderNeedsPaymentConfirmation({ payment_method: "card", payment_status: "failed", status: "received" })).toBe(true);
    expect(orderNeedsPaymentConfirmation({ payment_method: "card", payment_status: "paid", status: "received" })).toBe(false);
  });
});

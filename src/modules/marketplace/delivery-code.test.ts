import { describe, expect, it } from "vitest";
import { deriveDeliveryCode, safeEqual } from "./delivery-code";

const SECRET = "x".repeat(40);
const ORDER_A = "11111111-1111-4111-8111-111111111111";
const ORDER_B = "22222222-2222-4222-8222-222222222222";

describe("deriveDeliveryCode", () => {
  it("is a stable 6-digit code per seller order", async () => {
    const first = await deriveDeliveryCode(SECRET, ORDER_A);
    expect(first).toMatch(/^\d{6}$/);
    expect(await deriveDeliveryCode(SECRET, ORDER_A)).toBe(first);
  });
  it("differs between orders and between secrets", async () => {
    expect(await deriveDeliveryCode(SECRET, ORDER_A)).not.toBe(
      await deriveDeliveryCode(SECRET, ORDER_B),
    );
    expect(await deriveDeliveryCode("y".repeat(40), ORDER_A)).not.toBe(
      await deriveDeliveryCode(SECRET, ORDER_A),
    );
  });
});

describe("safeEqual", () => {
  it("compares strings exactly", () => {
    expect(safeEqual("123456", "123456")).toBe(true);
    expect(safeEqual("123456", "123457")).toBe(false);
    expect(safeEqual("12345", "123456")).toBe(false);
  });
});

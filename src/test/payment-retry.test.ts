import { describe, expect, it } from "vitest";
import { safePaymentRetryPath } from "@/lib/payment-retry";

describe("payment retry destinations", () => {
  it("accepts tenant-scoped subscription retries", () => {
    expect(safePaymentRetryPath("/app/my-school/billing?plan=business&cycle=monthly")).toBe("/app/my-school/billing?plan=business&cycle=monthly");
  });

  it("accepts a domain checkout retry for a valid domain", () => {
    expect(safePaymentRetryPath("/app/my-shop/domains_/checkout?domain=example.com")).toBe("/app/my-shop/domains_/checkout?domain=example.com");
  });

  it("accepts the tenant Live messages wallet as a safe payment return", () => {
    expect(safePaymentRetryPath("/app/my-live/live-messages")).toBe("/app/my-live/live-messages");
  });

  it("accepts InvesTrade deposit section as a payment return destination", () => {
    expect(safePaymentRetryPath("/investrade?view=deposit")).toBe("/investrade?view=deposit");
    expect(safePaymentRetryPath("/investrade")).toBe("/investrade");
  });

  it("rejects external URLs, protocol-relative URLs and unknown destinations", () => {
    expect(safePaymentRetryPath("https://evil.example")).toBeNull();
    expect(safePaymentRetryPath("//evil.example")).toBeNull();
    expect(safePaymentRetryPath("/admin")).toBeNull();
    expect(safePaymentRetryPath("/app/my-shop/billing?redirect=https://evil.example")).toBeNull();
  });
});

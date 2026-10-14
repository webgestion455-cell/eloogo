import { describe, expect, it } from "vitest";
import {
  isDomainAtRisk,
  isFailedInvoiceStatus,
  isPaymentFailureEvent,
  isSensitivePlatformAction,
  isStalePending,
} from "@/lib/superadmin-monitoring";

describe("Super Admin monitoring signal classification", () => {
  it("recognizes failed or overdue invoices and payment failures", () => {
    expect(isFailedInvoiceStatus("échouée")).toBe(true);
    expect(isFailedInvoiceStatus("payée")).toBe(false);
    expect(isPaymentFailureEvent("invoice.payment_failed")).toBe(true);
    expect(isPaymentFailureEvent("checkout.session.completed")).toBe(false);
  });

  it("flags sensitive administrative actions without flagging routine reads", () => {
    expect(isSensitivePlatformAction("payout.completed")).toBe(true);
    expect(isSensitivePlatformAction("tenant.suspended")).toBe(true);
    expect(isSensitivePlatformAction("overview.viewed")).toBe(false);
  });

  it("detects stale pending work and domain risks deterministically", () => {
    const now = Date.parse("2026-10-14T12:00:00.000Z");
    expect(isStalePending("2026-10-13T10:00:00.000Z", 24, now)).toBe(true);
    expect(isStalePending("2026-10-14T11:30:00.000Z", 24, now)).toBe(false);
    expect(isDomainAtRisk("pending_verification", null, now)).toBe(true);
    expect(isDomainAtRisk("active", "2026-10-20T00:00:00.000Z", now)).toBe(true);
    expect(isDomainAtRisk("active", "2027-10-20T00:00:00.000Z", now)).toBe(false);
  });
});

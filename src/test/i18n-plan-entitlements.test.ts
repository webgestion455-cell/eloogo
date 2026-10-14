import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import { PLAN_MATRIX } from "@/lib/plan-features";

describe("localized operational statuses and plan entitlements", () => {
  it("translates the order lifecycle into English instead of exposing database enum values", () => {
    expect(t("status.preparing", "en")).toBe("Preparing");
    expect(t("status.ready", "en")).toBe("Ready");
    expect(t("status.out_for_delivery", "en")).toBe("Out for delivery");
    expect(t("status.delivered", "en")).toBe("Delivered");
    expect(t("status.cancelled", "en")).toBe("Cancelled");
  });

  it("keeps the published plan matrix aligned with configured feature flags", () => {
    const essential = PLAN_MATRIX.find((p) => p.code === "essentiel");
    const pro = PLAN_MATRIX.find((p) => p.code === "pro");
    const business = PLAN_MATRIX.find((p) => p.code === "business");
    expect(essential?.features.online_payments).toBeFalsy();
    expect(pro?.features.online_payments).toBe(true);
    expect(pro?.features.commission).toBe(1.5);
    expect(business?.features.commission).toBe(0);
    expect(business?.features.multi_site).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { canAccessTenantRoute } from "@/lib/tenant-route-access";

describe("tenant route access", () => {
  const denyAll = () => false;

  it("allows a tenant member to open their own notification history without a module permission", () => {
    expect(canAccessTenantRoute("notifications", undefined, undefined, denyAll)).toBe(true);
  });

  it("allows checkout route shells while their pages enforce operation permissions", () => {
    expect(canAccessTenantRoute("payment", undefined, undefined, denyAll)).toBe(true);
    expect(canAccessTenantRoute("domains", "checkout", "settings.manage", () => true)).toBe(true);
    expect(canAccessTenantRoute("domains", "checkout", "settings.manage", denyAll)).toBe(false);
  });

  it("allows delivery managers to open the driver workspace as its page guard permits", () => {
    expect(canAccessTenantRoute("driver", undefined, "delivery.drive", (permission) => permission === "delivery.manage")).toBe(true);
    expect(canAccessTenantRoute("driver", undefined, "delivery.drive", denyAll)).toBe(false);
  });

  it("allows teachers with grade-entry permission into the restricted school workspace", () => {
    expect(canAccessTenantRoute("school", undefined, "school.manage", (permission) => permission === "rec.grade")).toBe(true);
    expect(canAccessTenantRoute("school", undefined, "school.manage", denyAll)).toBe(false);
  });

  it("continues to require the registered permission for ordinary tenant pages", () => {
    expect(canAccessTenantRoute("orders", undefined, "orders.view", () => true)).toBe(true);
    expect(canAccessTenantRoute("orders", undefined, "orders.view", denyAll)).toBe(false);
    expect(canAccessTenantRoute("unknown-page", undefined, undefined, denyAll)).toBe(false);
  });
});

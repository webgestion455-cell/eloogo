import { describe, expect, it } from "vitest";
import { isPublicRequestAllowedForSector, isValidNightCount } from "@/lib/public-request-policy";
import { buildPublicRequestNotification } from "@/lib/public-request-notifications";

describe("public request policy by sector", () => {
  it("allows fashion custom-order requests only for the fashion workflow", () => {
    expect(isPublicRequestAllowedForSector("fashion", "custom_order")).toBe(true);
    expect(isPublicRequestAllowedForSector("fashion", "appointment")).toBe(false);
    expect(isPublicRequestAllowedForSector("clinic", "custom_order")).toBe(false);
    expect(isPublicRequestAllowedForSector("hotel", "booking")).toBe(true);
    expect(isPublicRequestAllowedForSector("school", "student")).toBe(true);
    expect(isPublicRequestAllowedForSector("restaurant", "booking")).toBe(false);
  });

  it("accepts numeric night counts only from 1 through 365", () => {
    expect(isValidNightCount("1")).toBe(true);
    expect(isValidNightCount("365")).toBe(true);
    for (const value of ["", "0", "366", "-1", "1.5", "abc", "\\d"]) {
      expect(isValidNightCount(value), `invalid nights: ${value}`).toBe(false);
    }
  });

  it("uses a specific and privacy-conscious notification label for custom orders", () => {
    const notification = buildPublicRequestNotification({
      companyName: "Atelier ElooGo",
      slug: "atelier",
      kind: "custom_order",
      requestName: "Awa",
      phone: "+229 90000000",
      date: "2026-12-01T10:00:00.000Z",
    });
    expect(notification.subject).toContain("Demande de création sur mesure");
    expect(notification.html).toContain("Demande de création sur mesure");
    expect(notification.html).toContain("Ouvrir mon back-office");
    expect(notification.html).not.toContain("mesures corporelles");
  });
});

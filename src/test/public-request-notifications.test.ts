import { describe, expect, it } from "vitest";
import { buildPublicRequestNotification } from "@/lib/public-request-notifications";

describe("buildPublicRequestNotification", () => {
  it("creates a sector-specific, branded notification", () => {
    const result = buildPublicRequestNotification({
      companyName: "Clinique Exemple",
      slug: "clinique-exemple",
      kind: "appointment",
      requestName: "Awa",
      phone: "+229 90 00 00 00",
      date: "2026-11-20T09:00:00.000Z",
    });
    expect(result.subject).toContain("Demande de rendez-vous médical");
    expect(result.html).toContain("Ouvrir mon back-office");
    expect(result.html).toContain("Clinique Exemple");
  });

  it("escapes user-provided values to prevent HTML injection", () => {
    const result = buildPublicRequestNotification({
      companyName: "Boutique <script>",
      slug: "boutique",
      kind: "lead",
      requestName: "<img src=x onerror=alert(1)>",
      phone: "<b>000</b>",
    });
    expect(result.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(result.html).not.toContain("<img src=x");
    expect(result.html).not.toContain("<script>");
  });

  it("does not include free-text request messages or medical details", () => {
    const result = buildPublicRequestNotification({
      companyName: "Centre",
      slug: "centre",
      kind: "appointment",
      requestName: "Patient",
      phone: "00000000",
    });
    expect(result.html).not.toContain("diagnostic");
    expect(result.html).not.toContain("message médical");
  });
});

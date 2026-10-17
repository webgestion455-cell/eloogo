import { describe, expect, it } from "vitest";
import { buildSectorStructuredData } from "@/modules/sites/seo-schema";

describe("sector-aware public SEO structured data", () => {
  it.each([
    ["restaurant", "Restaurant"],
    ["school", "School"],
    ["clinic", "MedicalClinic"],
    ["hotel", "Hotel"],
    ["construction", "GeneralContractor"],
    ["commerce", "Store"],
    ["fashion", "ClothingStore"],
  ])("uses the %s schema for %s", (sector, schemaType) => {
    const result = buildSectorStructuredData({
      sector,
      name: "Entreprise exemple",
      phone: "+229 01 23 45 67",
      email: "contact@example.com",
      address: "Rue 12",
      city: "Cotonou",
      country: "BJ",
    });

    expect(result["@type"]).toBe(schemaType);
    expect(result.name).toBe("Entreprise exemple");
    expect(result.telephone).toBe("+229 01 23 45 67");
    expect(result.address).toEqual({
      "@type": "PostalAddress",
      streetAddress: "Rue 12",
      addressLocality: "Cotonou",
      addressCountry: "BJ",
    });
  });

  it("does not describe non-restaurants as restaurants or claim they accept table reservations", () => {
    const school = buildSectorStructuredData({ sector: "school", name: "École exemple" });
    expect(school["@type"]).toBe("School");
    expect(school).not.toHaveProperty("acceptsReservations");
    expect(school).not.toHaveProperty("address");
    expect(school).not.toHaveProperty("email");
  });

  it("falls back safely for unknown sectors", () => {
    expect(buildSectorStructuredData({ sector: "unknown", name: "Organisation" })["@type"]).toBe("Organization");
  });
});

import { describe, expect, it } from "vitest";
import { SECTORS, SECTOR_ROLES, bottomNavFor, navFor } from "@/modules/registry";
import { kindsFor } from "@/modules/kinds";
import { defaultSiteContent, sectionDefaultBody, templatesFor } from "@/modules/sites/templates";

describe("Mode & couture sector activation", () => {
  it("is available in onboarding and offers dedicated premium templates", () => {
    expect(SECTORS.find((sector) => sector.id === "fashion")?.available).toBe(true);
    expect(SECTOR_ROLES.fashion.map((role) => role.id)).toEqual(expect.arrayContaining([
      "owner", "manager", "designer", "tailor", "sales", "stock",
    ]));
    expect(templatesFor("fashion").map((template) => template.id)).toEqual(expect.arrayContaining([
      "atelier-mode", "couture-premium",
    ]));
  });

  it("provides an editable public fashion site with meaningful sections", () => {
    const site = defaultSiteContent("fashion", { name: "Atelier Étoile", template: "atelier-mode" });
    expect(site.sections.map((section) => section.type)).toEqual(expect.arrayContaining([
      "about", "products", "services", "testimonials", "faq", "articles", "request", "contact",
    ]));
    for (const type of ["about", "products", "services", "testimonials", "faq", "articles", "request", "contact"] as const) {
      expect(sectionDefaultBody("fashion", type).length, type).toBeGreaterThan(40);
    }
  });

  it("adds private atelier workflows and reuses commerce catalog/order capabilities", () => {
    const modules = ["core", "sites", "crm", "cms", "commerce", "fashion", "delivery", "marketing"];
    const kinds = kindsFor("fashion", modules).map((kind) => kind.id);
    expect(kinds).toEqual(expect.arrayContaining([
      "product", "sale", "stock", "collection", "measurement", "custom_order", "fitting", "fabric",
    ]));
  });

  it("prioritizes useful destinations in the mobile bottom navigation", () => {
    const modules = ["core", "sites", "crm", "cms", "commerce", "fashion", "delivery", "marketing"];
    const items = navFor("fashion", modules);
    const bottom = bottomNavFor(items, "fashion", 4).map((item) => item.key);
    expect(bottom).toEqual(["dashboard", "commerce-orders", "product", "custom_order"]);
  });
});

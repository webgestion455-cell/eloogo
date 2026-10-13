import { describe, expect, it } from "vitest";
import { defaultRestaurantContent, defaultSiteContent, fontFamilyFor, templatesFor } from "@/modules/sites/templates";

describe("sector-specific public site setup", () => {
  it("offers dedicated premium templates for each non-restaurant sector", () => {
    for (const sector of ["school", "clinic", "hotel", "construction", "commerce"]) {
      const templates = templatesFor(sector);
      expect(templates.length).toBeGreaterThanOrEqual(5);
      expect(templates.some((template) => template.sector === sector)).toBe(true);
    }
  });

  it("keeps restaurant templates separate from generic templates", () => {
    expect(templatesFor("restaurant").map((template) => template.id)).toEqual([
      "bistro", "moderne", "terroir",
    ]);
  });

  it("configures the correct primary section and CTA for each sector", () => {
    const cases = [
      ["school", "services", "Demander une inscription"],
      ["clinic", "services", "Prendre rendez-vous"],
      ["hotel", "rooms", "Réserver une chambre"],
      ["construction", "services", "Demander un devis"],
      ["commerce", "products", "Voir les produits"],
    ] as const;

    for (const [sector, main, cta] of cases) {
      const site = defaultSiteContent(sector, { name: "Entreprise test", template: "classique" });
      expect(site.sections.some((section) => section.type === main)).toBe(true);
      expect(site.hero.ctaLabel).toBe(cta);
      expect(site.seo.title).toContain("Entreprise test");
    }
  });
});


describe("restaurant public website", () => {
  it("includes menu, online ordering, table reservations and contact journeys", () => {
    const site = defaultRestaurantContent({ name: "Restaurant test", template: "bistro" });
    const types = site.sections.map((section) => section.type);
    expect(types).toEqual(expect.arrayContaining(["about", "menu", "order", "reservation", "reviews", "contact"]));
    expect(site.hero.ctaLabel).toBe("Commander");
  });

  it("honors serif and sans typography instead of rendering both as sans", () => {
    expect(fontFamilyFor("serif")).toContain("Georgia");
    expect(fontFamilyFor("sans")).toBe("var(--font-sans)");
  });
});

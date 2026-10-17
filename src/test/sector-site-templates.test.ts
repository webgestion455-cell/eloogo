import { describe, expect, it } from "vitest";
import { defaultRestaurantContent, defaultSiteContent, fontFamilyFor, sectionDefaultBody, templatesFor } from "@/modules/sites/templates";
import { shouldRenderContentSection } from "@/modules/sites/public-section-visibility";

describe("sector-specific public site setup", () => {
  it("offers dedicated premium templates for each non-restaurant sector", () => {
    for (const sector of ["school", "clinic", "hotel", "construction", "commerce"]) {
      const templates = templatesFor(sector);
      expect(templates.length).toBeGreaterThanOrEqual(5);
      expect(templates.some((template) => template.sector === sector)).toBe(true);
    }
  });


  it("provides detailed copy for every default public page in every sector", () => {
    const cases = [
      ["school", ["about", "services", "testimonials", "faq", "articles", "request", "contact"]],
      ["clinic", ["about", "services", "testimonials", "faq", "articles", "request", "contact"]],
      ["hotel", ["about", "rooms", "reviews", "faq", "request", "contact"]],
      ["construction", ["about", "services", "testimonials", "articles", "request", "faq", "contact"]],
      ["commerce", ["about", "products", "reviews", "faq", "articles", "request", "contact"]],
      ["restaurant", ["about", "menu", "order", "reservation", "reviews", "contact"]],
    ] as const;
    for (const [sector, types] of cases) {
      for (const type of types) {
        expect(sectionDefaultBody(sector, type as never).length, `${sector}/${type}`).toBeGreaterThan(40);
      }
    }
  });

  it("creates a detailed, editable copy for new non-restaurant sector sites", () => {
    for (const sector of ["school", "clinic", "hotel", "construction", "commerce"]) {
      const site = defaultSiteContent(sector, { name: "Entreprise test", template: "classique" });
      expect(site.sections.every((section) => Boolean(section.body && section.body.length > 40))).toBe(true);
      expect(site.sections.every((section) => section.image === undefined)).toBe(true);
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


describe("public content section visibility", () => {
  it("hides FAQ and testimonial sections until their content exists", () => {
    expect(shouldRenderContentSection("faq", [])).toBe(false);
    expect(shouldRenderContentSection("testimonials", [])).toBe(false);
    expect(shouldRenderContentSection("faq", [{ kind: "faq" }])).toBe(true);
    expect(shouldRenderContentSection("testimonials", [{ kind: "testimonial" }])).toBe(true);
  });

  it("only exposes published articles on public websites", () => {
    expect(shouldRenderContentSection("articles", [{ kind: "article", status: "brouillon" }])).toBe(false);
    expect(shouldRenderContentSection("articles", [{ kind: "article", status: "publié" }])).toBe(true);
  });

  it("does not hide non-collection sections", () => {
    expect(shouldRenderContentSection("contact", [])).toBe(true);
  });
});

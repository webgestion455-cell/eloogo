import { describe, expect, it } from "vitest";
import { ensureCommerceProductsSection } from "@/modules/sites/commerce-catalog-integrity";
import type { SiteContent } from "@/modules/sites/templates";

const content = {
  theme: { primary: "#000000", accent: "#ffffff", font: "sans", style: "modern" },
  brand: { name: "Test", tagline: "Test" },
  hero: { title: "Test", subtitle: "Test", ctaLabel: "Voir" },
  sections: [{ id: "about", type: "about", visible: true, title: "À propos" }],
  contact: {}, social: {}, gallery: [], footer: { text: "" }, seo: { title: "Test", description: "Test" },
} as SiteContent;

describe("commerce catalogue integrity", () => {
  it("adds a visible products page when legacy commerce content has none", () => {
    const result = ensureCommerceProductsSection(content, "commerce", [{ id: "p1", kind: "product", title: "Produit" }]);
    expect(result.sections.some((section) => section.type === "products" && section.visible)).toBe(true);
  });
  it("restores an intentionally hidden legacy products section when public products exist", () => {
    const legacy = { ...content, sections: [...content.sections, { id: "shop", type: "products" as const, visible: false, title: "Boutique" }] };
    const result = ensureCommerceProductsSection(legacy, "commerce", [{ id: "p1", kind: "product", title: "Produit" }]);
    expect(result.sections.find((section) => section.id === "shop")).toMatchObject({ visible: true, title: "Boutique" });
  });
  it("does not change other sectors or catalogues without public products", () => {
    expect(ensureCommerceProductsSection(content, "hotel", [{ id: "p1", kind: "product", title: "Produit" }])).toBe(content);
    expect(ensureCommerceProductsSection(content, "commerce", [])).toBe(content);
  });
});

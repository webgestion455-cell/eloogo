import type { SiteContent } from "@/modules/sites/templates";

type PublicProductRecord = { kind: string; id: string; title: string };

export function ensureCommerceProductsSection(
  content: SiteContent,
  sector: string,
  records: PublicProductRecord[],
): SiteContent {
  if (sector !== "commerce" || !records.some((record) => record.kind === "product")) return content;

  const sections = Array.isArray(content.sections) ? content.sections : [];
  const existing = sections.find((section) => section.type === "products");
  if (existing?.visible) return content;

  const normalized = existing
    ? { ...existing, visible: true, title: existing.title?.trim() || "Nos produits" }
    : {
        id: "products",
        type: "products" as const,
        visible: true,
        title: "Nos produits",
        body: "Découvrez notre sélection et ajoutez vos articles au panier.",
      };

  return {
    ...content,
    sections: existing
      ? sections.map((section) => section.id === existing.id ? normalized : section)
      : [...sections, normalized],
  };
}

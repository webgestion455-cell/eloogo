// Theme -> Template -> Sections -> Tenant content.
// New templates are data: add an entry here; renderers are shared per section type.

export type SectionType = "about" | "menu" | "order" | "reservation" | "reviews" | "gallery" | "contact";

export type Section = { id: string; type: SectionType; visible: boolean; title: string; body?: string };

export type SiteContent = {
  theme: { primary: string; accent: string; font: "serif" | "sans"; style: "classic" | "modern" };
  brand: { name: string; tagline: string; logoUrl?: string };
  hero: { title: string; subtitle: string; image?: string; ctaLabel: string };
  sections: Section[];
  contact: { phone?: string; email?: string; address?: string; hours?: string };
  social: { instagram?: string; facebook?: string; whatsapp?: string; tiktok?: string };
  gallery: string[];
  footer: { text: string };
  seo: { title: string; description: string; ogImage?: string };
};

export const SECTION_LABELS: Record<SectionType, string> = {
  about: "À propos",
  menu: "Notre carte",
  order: "Commander en ligne",
  reservation: "Réserver une table",
  reviews: "Avis clients",
  gallery: "Galerie",
  contact: "Contact & horaires",
};

export const TEMPLATES = [
  { id: "bistro", sector: "restaurant", name: "Bistro", desc: "Chaleureux, typographie élégante", theme: { primary: "#1f4d3a", accent: "#c9a14a", font: "serif", style: "classic" } },
  { id: "moderne", sector: "restaurant", name: "Moderne", desc: "Épuré, contrasté, direct", theme: { primary: "#111827", accent: "#f97316", font: "sans", style: "modern" } },
  { id: "terroir", sector: "restaurant", name: "Terroir", desc: "Tons terre, convivial", theme: { primary: "#7c2d12", accent: "#eab308", font: "serif", style: "classic" } },
] as const;

export function defaultRestaurantContent(input: {
  name: string; template: string; city?: string; phone?: string; email?: string; address?: string; heroImage?: string;
}): SiteContent {
  const tpl = TEMPLATES.find((t) => t.id === input.template) ?? TEMPLATES[0];
  const sections: Section[] = (["about", "menu", "order", "reservation", "reviews", "contact"] as SectionType[]).map((type) => ({
    id: type, type, visible: true, title: SECTION_LABELS[type],
    body: type === "about" ? `Bienvenue chez ${input.name}. Une cuisine généreuse, des produits frais et un accueil chaleureux${input.city ? ` au cœur de ${input.city}` : ""}.` : undefined,
  }));
  return {
    theme: { ...tpl.theme },
    brand: { name: input.name, tagline: "Cuisine maison, servie avec le sourire" },
    hero: { title: input.name, subtitle: "Commandez en ligne, faites-vous livrer ou réservez votre table.", image: input.heroImage, ctaLabel: "Commander" },
    sections,
    contact: { phone: input.phone, email: input.email, address: input.address, hours: "Lun–Sam : 11h – 23h" },
    social: {},
    gallery: [],
    footer: { text: `© ${new Date().getFullYear()} ${input.name}` },
    seo: { title: `${input.name} — Restaurant${input.city ? ` à ${input.city}` : ""}`, description: `Découvrez la carte de ${input.name}, commandez en ligne et réservez votre table.` },
  };
}

/** Readable text color for a hex background. */
export function onColor(hex: string) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#111111" : "#ffffff";
}

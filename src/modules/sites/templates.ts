// Theme -> Template -> Sections -> Tenant content.
// New templates are data: add an entry here; renderers are shared per section type.

export type SectionType = "about" | "menu" | "order" | "reservation" | "reviews" | "gallery" | "contact" | "services" | "rooms" | "products" | "faq" | "testimonials" | "articles" | "request";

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
  services: "Nos services",
  rooms: "Nos chambres",
  products: "Nos produits",
  faq: "Questions fréquentes",
  testimonials: "Témoignages",
  articles: "Actualités",
  request: "Prendre contact",
};

export const TEMPLATES = [
  { id: "bistro", sector: "restaurant", name: "Bistro", desc: "Chaleureux, typographie élégante", theme: { primary: "#1f4d3a", accent: "#c9a14a", font: "serif", style: "classic" } },
  { id: "moderne", sector: "restaurant", name: "Moderne", desc: "Épuré, contrasté, direct", theme: { primary: "#111827", accent: "#f97316", font: "sans", style: "modern" } },
  { id: "terroir", sector: "restaurant", name: "Terroir", desc: "Tons terre, convivial", theme: { primary: "#7c2d12", accent: "#eab308", font: "serif", style: "classic" } },
  { id: "classique", sector: "*", name: "Classique", desc: "Sobre, rassurant, professionnel", theme: { primary: "#111111", accent: "#e5e5e5", font: "sans", style: "classic" } },
  { id: "azur", sector: "*", name: "Azur", desc: "Frais, lumineux, moderne", theme: { primary: "#1d4ed8", accent: "#dbeafe", font: "sans", style: "modern" } },
  { id: "emeraude", sector: "*", name: "Émeraude", desc: "Naturel et premium", theme: { primary: "#065f46", accent: "#d1fae5", font: "serif", style: "classic" } },
] as const;

export function templatesFor(sector: string) {
  return TEMPLATES.filter((t) => t.sector === sector || (sector !== "restaurant" && t.sector === "*"));
}

const SECTOR_COPY: Record<string, { tagline: string; subtitle: string; cta: string; about: string; main: SectionType; request: string; seo: string }> = {
  school: { tagline: "Apprendre, grandir, réussir", subtitle: "Un établissement engagé pour la réussite de chaque élève.", cta: "Demander une inscription", about: "Notre établissement accompagne chaque élève avec une équipe pédagogique engagée.", main: "services", request: "Demande d'inscription", seo: "École" },
  clinic: { tagline: "Votre santé, notre priorité", subtitle: "Prenez rendez-vous en ligne avec nos praticiens.", cta: "Prendre rendez-vous", about: "Une équipe médicale à votre écoute, dans un cadre moderne et bienveillant.", main: "services", request: "Prendre rendez-vous", seo: "Clinique" },
  hotel: { tagline: "Séjournez en toute sérénité", subtitle: "Des chambres confortables et un accueil attentionné.", cta: "Réserver une chambre", about: "Un hôtel pensé pour votre confort, que vous voyagiez pour le travail ou le plaisir.", main: "rooms", request: "Demande de réservation", seo: "Hôtel" },
  construction: { tagline: "Bâtir avec exigence", subtitle: "Construction, rénovation et suivi de chantier de A à Z.", cta: "Demander un devis", about: "Une entreprise de BTP qui livre des ouvrages solides, dans les délais et le budget.", main: "services", request: "Demande de devis", seo: "Entreprise BTP" },
  commerce: { tagline: "La qualité au meilleur prix", subtitle: "Découvrez nos produits et commandez facilement.", cta: "Voir les produits", about: "Une boutique proche de vous, avec des produits sélectionnés avec soin.", main: "products", request: "Nous contacter", seo: "Boutique" },
};

export function defaultSiteContent(sector: string, input: { name: string; template: string; city?: string; phone?: string; email?: string; address?: string; heroImage?: string }): SiteContent {
  if (sector === "restaurant") return defaultRestaurantContent(input);
  const copy = SECTOR_COPY[sector] ?? SECTOR_COPY.commerce!;
  const tpl = TEMPLATES.find((t) => t.id === input.template) ?? TEMPLATES.find((t) => t.id === "classique")!;
  const types: SectionType[] = ["about", copy.main, "testimonials", "faq", "articles", "request", "contact"];
  return {
    theme: { ...tpl.theme },
    brand: { name: input.name, tagline: copy.tagline },
    hero: { title: input.name, subtitle: copy.subtitle, image: input.heroImage, ctaLabel: copy.cta },
    sections: types.map((type) => ({ id: type, type, visible: true, title: type === "request" ? copy.request : SECTION_LABELS[type], body: type === "about" ? `${copy.about}${input.city ? ` Basés à ${input.city}.` : ""}` : undefined })),
    contact: { phone: input.phone, email: input.email, address: input.address, hours: "Lun–Ven : 8h – 18h" },
    social: {}, gallery: [],
    footer: { text: `© ${new Date().getFullYear()} ${input.name}` },
    seo: { title: `${input.name} — ${copy.seo}${input.city ? ` à ${input.city}` : ""}`, description: `${input.name} : ${copy.subtitle}` },
  };
}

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

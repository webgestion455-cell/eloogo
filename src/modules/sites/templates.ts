// Theme -> Template -> Sections -> Tenant content.
// New templates are data: add an entry here; renderers are shared per section type.

export type SectionType = "about" | "menu" | "order" | "reservation" | "reviews" | "gallery" | "contact" | "services" | "rooms" | "products" | "faq" | "testimonials" | "articles" | "request";

export type Section = { id: string; type: SectionType; visible: boolean; title: string; body?: string; image?: string };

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
  { id: "campus", sector: "school", name: "Campus", desc: "Éducatif, lumineux et rassurant", theme: { primary: "#174a7e", accent: "#f4b942", font: "sans", style: "modern" } },
  { id: "academie", sector: "school", name: "Académie", desc: "Institutionnel, élégant et intemporel", theme: { primary: "#173b35", accent: "#c8a96a", font: "serif", style: "classic" } },
  { id: "clinique", sector: "clinic", name: "Clinique", desc: "Santé, confiance et clarté", theme: { primary: "#126b70", accent: "#d4f0ec", font: "sans", style: "modern" } },
  { id: "serenite", sector: "clinic", name: "Sérénité", desc: "Médical premium, apaisant et épuré", theme: { primary: "#244b68", accent: "#a9d6c7", font: "serif", style: "classic" } },
  { id: "evasion", sector: "hotel", name: "Évasion", desc: "Hospitalité haut de gamme et chaleureuse", theme: { primary: "#243b35", accent: "#d4b477", font: "serif", style: "classic" } },
  { id: "boutique-hotel", sector: "hotel", name: "Boutique Hôtel", desc: "Contemporain, raffiné et contrasté", theme: { primary: "#26233a", accent: "#d6b6a1", font: "sans", style: "modern" } },
  { id: "batisseur", sector: "construction", name: "Bâtisseur", desc: "Robuste, précis et professionnel", theme: { primary: "#243746", accent: "#f0a52b", font: "sans", style: "modern" } },
  { id: "atelier-archi", sector: "construction", name: "Atelier Architecture", desc: "Architecture contemporaine, sobre et premium", theme: { primary: "#383a36", accent: "#d8d4ca", font: "serif", style: "classic" } },
  { id: "boutique", sector: "commerce", name: "Boutique", desc: "Vitrine produit claire et orientée conversion", theme: { primary: "#24324a", accent: "#e9a23b", font: "sans", style: "modern" } },
  { id: "marche", sector: "commerce", name: "Marché", desc: "Proximité, authenticité et convivialité", theme: { primary: "#35634b", accent: "#f2d49b", font: "serif", style: "classic" } },
  { id: "live-support", sector: "live_chat", name: "Live Support", desc: "Support client moderne, clair et orienté conversation", theme: { primary: "#2563eb", accent: "#dbeafe", font: "sans", style: "modern" } },
  { id: "service-client", sector: "live_chat", name: "Service Client", desc: "Accueil professionnel et contact rapide", theme: { primary: "#0f766e", accent: "#ccfbf1", font: "sans", style: "classic" } },
  { id: "atelier-mode", sector: "fashion", name: "Atelier de créateur", desc: "Éditorial, élégant et centré sur le savoir-faire", theme: { primary: "#30252b", accent: "#d7a6a0", font: "serif", style: "classic" } },
  { id: "couture-premium", sector: "fashion", name: "Couture premium", desc: "Minimaliste, raffiné et orienté collection", theme: { primary: "#18181b", accent: "#d4af78", font: "sans", style: "modern" } },
  { id: "classique", sector: "*", name: "Classique", desc: "Sobre, rassurant, professionnel", theme: { primary: "#111111", accent: "#e5e5e5", font: "sans", style: "classic" } },
  { id: "azur", sector: "*", name: "Azur", desc: "Frais, lumineux, moderne", theme: { primary: "#1d4ed8", accent: "#dbeafe", font: "sans", style: "modern" } },
  { id: "live-support", sector: "live_chat", name: "Live Support", desc: "Support client moderne, clair et orienté conversation", theme: { primary: "#2563eb", accent: "#dbeafe", font: "sans", style: "modern" } },
  { id: "service-client", sector: "live_chat", name: "Service Client", desc: "Accueil professionnel et contact rapide", theme: { primary: "#0f766e", accent: "#ccfbf1", font: "sans", style: "classic" } },
  { id: "emeraude", sector: "*", name: "Émeraude", desc: "Naturel et premium", theme: { primary: "#065f46", accent: "#d1fae5", font: "serif", style: "classic" },
] as const;

export function templatesFor(sector: string) {
  return TEMPLATES.filter((t) => t.sector === sector || (sector !== "restaurant" && t.sector === "*"));
}

const SECTOR_COPY: Record<string, { tagline: string; subtitle: string; cta: string; about: string; main: SectionType; request: string; seo: string }> = {\n  live_chat: { tagline: "Toujours à votre écoute", subtitle: "Une équipe disponible pour répondre à vos questions et accompagner vos clients.", cta: "Discuter avec notre équipe", about: "Contactez notre équipe pour obtenir une réponse rapide, un conseil ou une aide personnalisée.", main: "contact", request: "Contacter le support", seo: "Service client" },
  school: { tagline: "Apprendre, grandir, réussir", subtitle: "Un établissement engagé pour la réussite de chaque élève.", cta: "Demander une inscription", about: "Notre établissement accompagne chaque élève avec une équipe pédagogique engagée.", main: "services", request: "Demande d'inscription", seo: "École" },
  clinic: { tagline: "Votre santé, notre priorité", subtitle: "Prenez rendez-vous en ligne avec nos praticiens.", cta: "Prendre rendez-vous", about: "Une équipe médicale à votre écoute, dans un cadre moderne et bienveillant.", main: "services", request: "Prendre rendez-vous", seo: "Clinique" },
  hotel: { tagline: "Séjournez en toute sérénité", subtitle: "Des chambres confortables et un accueil attentionné.", cta: "Réserver une chambre", about: "Un hôtel pensé pour votre confort, que vous voyagiez pour le travail ou le plaisir.", main: "rooms", request: "Demande de réservation", seo: "Hôtel" },
  construction: { tagline: "Bâtir avec exigence", subtitle: "Construction, rénovation et suivi de chantier de A à Z.", cta: "Demander un devis", about: "Une entreprise de BTP qui livre des ouvrages solides, dans les délais et le budget.", main: "services", request: "Demande de devis", seo: "Entreprise BTP" },
  commerce: { tagline: "La qualité au meilleur prix", subtitle: "Découvrez nos produits et commandez facilement.", cta: "Voir les produits", about: "Une boutique proche de vous, avec des produits sélectionnés avec soin.", main: "products", request: "Nous contacter", seo: "Boutique" },
  fashion: { tagline: "Le style, la coupe et le savoir-faire", subtitle: "Découvrez nos créations, nos collections et notre service de couture sur mesure.", cta: "Découvrir la collection", about: "Un atelier de mode qui associe créativité, finitions soignées et accompagnement personnalisé, de la première idée à l’essayage final.", main: "products", request: "Demander une création sur mesure", seo: "Mode & couture" },
};

const SECTOR_SECTION_BODY: Record<string, Partial<Record<SectionType, string>>> = {
  restaurant: {
    about: "Une cuisine généreuse, des ingrédients choisis avec soin et une équipe qui met l’accueil au centre de chaque visite. Découvrez notre univers, nos spécialités et les petites attentions qui rendent chaque repas mémorable.",
    menu: "Explorez notre carte, nos spécialités du moment et les accompagnements proposés par la maison. Les descriptions et les prix sont affichés avec chaque plat ; contactez-nous pour connaître les allergènes ou les suggestions du jour.",
    order: "Commandez simplement depuis votre téléphone, choisissez les plats et précisez votre mode de retrait ou de livraison. Notre équipe prépare votre commande et vous tient informé des prochaines étapes.",
    reservation: "Choisissez la date et l’heure souhaitées et indiquez le nombre de convives. Votre demande est transmise à notre équipe, qui vous recontactera pour confirmer la disponibilité de la table.",
    reviews: "Les retours de nos clients nous aident à améliorer constamment l’accueil, la qualité des plats et le service. Découvrez leurs expériences et partagez la vôtre après votre visite.",
    contact: "Pour une question sur la carte, un événement privé ou une demande particulière, contactez directement notre équipe. Les horaires, l’adresse et les coordonnées ci-dessous vous aident à préparer votre visite.",
  },
  school: {
    about: "Notre établissement accompagne chaque élève dans ses apprentissages, son autonomie et son épanouissement. Nous travaillons en lien avec les familles pour créer un cadre exigeant, bienveillant et propice à la réussite.",
    services: "Découvrez les cycles proposés, les dispositifs d’accompagnement, les activités éducatives et les services destinés aux élèves et à leurs familles. Les informations de chaque programme peuvent être précisées par l’administration de l’établissement.",
    testimonials: "Les familles et les anciens élèves partagent leur expérience de l’accompagnement pédagogique, de la vie scolaire et de l’environnement d’apprentissage. Ces témoignages reflètent les points qui comptent au quotidien pour la communauté éducative.",
    faq: "Retrouvez les réponses pratiques sur les admissions, les pièces à fournir, les horaires, les frais et le suivi scolaire. Pour toute situation particulière, le secrétariat reste votre interlocuteur privilégié.",
    articles: "Suivez les actualités de l’établissement, les événements scolaires, les annonces aux familles et les temps forts de la vie pédagogique. Cette rubrique peut être mise à jour par l’équipe autorisée.",
    request: "Présentez votre demande d’admission en ligne en renseignant les informations de l’élève et de son responsable légal. L’équipe administrative étudiera le dossier et vous indiquera les prochaines étapes.",
    contact: "Le secrétariat vous accompagne pour les admissions, les documents scolaires et les questions de vie scolaire. Retrouvez les coordonnées et horaires de l’établissement pour préparer votre visite ou contacter l’équipe.",
  },
  clinic: {
    about: "Notre équipe de santé vous accueille avec écoute, confidentialité et attention. Nous privilégions une prise en charge claire, des informations compréhensibles et une orientation adaptée aux besoins de chaque patient.",
    services: "Découvrez les spécialités, consultations et services proposés par notre structure. Les disponibilités et les modalités de prise en charge peuvent varier selon le praticien ; contactez l’accueil si vous avez besoin d’une orientation.",
    testimonials: "Les expériences partagées par les patients mettent en avant l’accueil, l’écoute et la qualité du parcours de soins. Les informations médicales personnelles ne doivent jamais être publiées dans les témoignages.",
    faq: "Consultez les informations utiles sur la prise de rendez-vous, les horaires, les documents à apporter et les modalités d’accueil. En cas d’urgence médicale, contactez immédiatement les services d’urgence locaux plutôt que d’utiliser ce formulaire.",
    articles: "Retrouvez les actualités de la clinique, les campagnes de prévention et les informations pratiques validées par l’équipe. Les contenus publiés ici ont vocation à informer et ne remplacent pas une consultation médicale.",
    request: "Transmettez une demande de rendez-vous avec vos coordonnées et le créneau souhaité. Évitez de saisir des informations médicales sensibles dans le formulaire ; l’accueil vous recontactera pour organiser la prise en charge.",
    contact: "Notre accueil répond à vos questions sur les consultations, les horaires et l’accès au centre. En cas d’urgence, n’attendez pas une réponse en ligne : contactez les services d’urgence de votre région.",
  },
  hotel: {
    about: "Nous proposons un séjour pensé autour du confort, de la qualité de l’accueil et d’une expérience simple à organiser. Que vous voyagiez pour affaires, en famille ou pour vous détendre, notre équipe vous accompagne avant et pendant votre séjour.",
    rooms: "Parcourez les chambres et catégories disponibles, leurs équipements et leurs tarifs indicatifs. Indiquez vos dates et vos besoins dans la demande de réservation ; la disponibilité finale doit être confirmée par l’établissement.",
    reviews: "Découvrez les retours des voyageurs sur le confort, l’accueil et les services de l’établissement. Ces avis permettent aux futurs clients de mieux préparer leur séjour.",
    faq: "Consultez les informations concernant l’arrivée, le départ, les réservations, les équipements et les demandes particulières. Pour un besoin spécifique, contactez directement la réception avant de réserver.",
    request: "Indiquez vos dates d’arrivée, vos besoins et vos coordonnées pour demander une réservation. Votre demande n’est définitive qu’après confirmation de la disponibilité et des conditions par l’établissement.",
    contact: "La réception peut vous renseigner sur l’accès, les horaires, les équipements et les demandes de séjour. Retrouvez ici l’adresse et les coordonnées utiles avant votre arrivée.",
  },
  construction: {
    about: "Nous accompagnons les particuliers, entreprises et maîtres d’ouvrage dans leurs projets de construction, rénovation et aménagement. Notre approche privilégie la préparation, le suivi du chantier, la sécurité et la transparence des échanges.",
    services: "Découvrez nos prestations, les types d’ouvrages réalisés et les étapes d’accompagnement, de l’étude initiale à la livraison. Chaque projet fait l’objet d’un échange technique afin de préciser les besoins, les contraintes et le périmètre du devis.",
    testimonials: "Les clients partagent leur expérience sur la qualité d’exécution, le suivi du chantier et la communication pendant les travaux. Les références et réalisations peuvent être ajoutées pour illustrer concrètement notre savoir-faire.",
    articles: "Consultez nos actualités, conseils de préparation de chantier, réalisations récentes et informations sur les matériaux. Les contenus publiés doivent être adaptés au contexte et aux règles locales applicables.",
    request: "Décrivez votre projet, sa localisation, le type de travaux et le calendrier envisagé. Notre équipe pourra ensuite vous demander les plans, mesures, photos ou documents nécessaires à une estimation sérieuse.",
    faq: "Retrouvez les réponses sur les devis, les délais, les étapes d’un chantier, le suivi et les garanties. Les engagements définitifs sont précisés dans le devis et les documents contractuels propres à chaque projet.",
    contact: "Contactez notre équipe pour discuter d’un projet, organiser une visite ou transmettre des informations techniques. Précisez la localisation et le type de travaux afin de faciliter la première prise de contact.",
  },
  fashion: {
    about: "Notre atelier imagine des pièces élégantes et durables, réalisées avec attention aux coupes, aux matières et aux finitions. Chaque création est pensée pour valoriser la personne qui la porte.",
    products: "Découvrez les pièces disponibles, les nouveautés et les créations de nos collections. Les tailles, couleurs, matières, prix et disponibilités sont indiqués lorsqu’ils sont renseignés par l’atelier.",
    services: "Nous proposons la confection sur mesure, les retouches, les conseils de style et l’accompagnement pour les tenues de cérémonie. Les délais et tarifs sont confirmés avec l’atelier avant validation de la commande.",
    testimonials: "Les retours de nos clients témoignent de l’écoute, du confort des coupes et du soin apporté aux finitions. Seuls les témoignages autorisés par leurs auteurs doivent être publiés.",
    faq: "Retrouvez les informations sur les prises de mesures, les essayages, les délais de confection, les acomptes, les retouches et les échanges. Pour une demande particulière, contactez directement l’atelier.",
    articles: "Découvrez les coulisses de l’atelier, les conseils d’entretien, les inspirations de saison et les nouvelles collections.",
    request: "Décrivez votre projet de tenue, la date souhaitée et vos préférences. L’atelier vous recontactera pour préciser les matières, les mesures, le budget et les étapes de confection.",
    contact: "Contactez l’atelier pour une prise de mesure, un essayage, une retouche ou un projet de création. Les coordonnées et horaires ci-dessous vous permettent d’organiser votre visite.",
  },
  commerce: {
    about: "Nous sélectionnons des produits utiles et de qualité, avec une attention portée au conseil, à la disponibilité et au service après-vente. Notre équipe vous aide à trouver la bonne référence selon vos besoins et votre budget.",
    products: "Parcourez notre catalogue et consultez les descriptions, caractéristiques, prix et disponibilités affichés. Contactez-nous si vous recherchez une variante, une quantité particulière ou une information qui ne figure pas sur la fiche produit.",
    reviews: "Les avis clients partagent des retours sur la qualité des produits, la livraison et le service. Ils aident les futurs acheteurs à faire un choix éclairé.",
    faq: "Retrouvez les informations pratiques sur les commandes, les modes de paiement, la livraison, les retours et le service après-vente. Les conditions applicables à chaque achat doivent être confirmées avant la validation de la commande.",
    articles: "Découvrez les nouveautés, guides de choix, conseils d’utilisation et actualités de la boutique. Cette rubrique permet de présenter les nouveaux arrivages et de répondre aux questions fréquentes des clients.",
    request: "Une question sur un produit, une commande en quantité ou une disponibilité ? Envoyez votre demande et indiquez la référence recherchée afin que notre équipe puisse vous répondre plus efficacement.",
    contact: "Notre équipe vous renseigne sur les produits, les commandes, la disponibilité et les modalités de livraison. Utilisez les coordonnées ci-dessous pour nous joindre ou préparer votre visite.",
  },
};

export function sectionDefaultBody(sector: string, type: SectionType): string {
  return SECTOR_SECTION_BODY[sector]?.[type] ?? "";
}

export function defaultSiteContent(sector: string, input: { name: string; template: string; city?: string; phone?: string; email?: string; address?: string; heroImage?: string }): SiteContent {
  if (sector === "restaurant") return defaultRestaurantContent(input);
  const copy = SECTOR_COPY[sector] ?? SECTOR_COPY.commerce!;
  const tpl = TEMPLATES.find((t) => t.id === input.template) ?? TEMPLATES.find((t) => t.id === "classique")!;
  const sectorSections: Record<string, SectionType[]> = {
    school: ["about", "services", "testimonials", "faq", "articles", "request", "contact"],
    clinic: ["about", "services", "testimonials", "faq", "articles", "request", "contact"],
    hotel: ["about", "rooms", "reviews", "faq", "request", "contact"],
    construction: ["about", "services", "testimonials", "articles", "request", "faq", "contact"],
    commerce: ["about", "products", "reviews", "faq", "articles", "request", "contact"],
    fashion: ["about", "products", "services", "testimonials", "faq", "articles", "request", "contact"],
  };
  const types: SectionType[] = sectorSections[sector] ?? ["about", copy.main, "testimonials", "faq", "articles", "request", "contact"];
  return {
    theme: { ...tpl.theme },
    brand: { name: input.name, tagline: copy.tagline },
    hero: { title: input.name, subtitle: copy.subtitle, image: input.heroImage, ctaLabel: copy.cta },
    sections: types.map((type) => ({ id: type, type, visible: true, title: type === "request" ? copy.request : SECTION_LABELS[type], body: type === "about" ? `${copy.about}${input.city ? ` Basés à ${input.city}.` : ""}` : sectionDefaultBody(sector, type) })),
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
    body: type === "about" ? `Bienvenue chez ${input.name}. Une cuisine généreuse, des produits frais et un accueil chaleureux${input.city ? ` au cœur de ${input.city}` : ""}.` : sectionDefaultBody("restaurant", type),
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

/** Font stack applied to public websites. */
export function fontFamilyFor(font: "serif" | "sans") {
  return font === "serif" ? 'Georgia, "Times New Roman", serif' : "var(--font-sans)";
}

/** Readable text color for a hex background. */
export function onColor(hex: string) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#111111" : "#ffffff";
}

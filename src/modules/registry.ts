import { kindsFor } from "./kinds";
import {
  LayoutDashboard, Receipt, ChefHat, UtensilsCrossed, CalendarDays, Users, Bike, Navigation, ClipboardCheck, Boxes,
  Globe, Megaphone, UserCog, CreditCard, ScrollText, Settings, Wallet, Link2, Star, MessageSquareText, MessageCircle, Share2, School, type LucideIcon,
} from "lucide-react";

/** Sectors the platform can host. Only "available" ones can be created today. */
export const SECTORS = [
  { id: "restaurant", name: "Restaurant", desc: "Menu, commandes, livraison suivie, réservations", available: true },
  { id: "school", name: "École", desc: "Élèves, classes, notes, paiements", available: true },
  { id: "clinic", name: "Clinique", desc: "Patients, rendez-vous, dossiers", available: true },
  { id: "hotel", name: "Hôtel", desc: "Chambres, réservations, check-in", available: true },
  { id: "construction", name: "BTP", desc: "Chantiers, devis, équipes", available: true },
  { id: "commerce", name: "Commerce", desc: "Produits, stock, commandes", available: true },
  { id: "fashion", name: "Mode & couture", desc: "Collections, mesures clients, commandes sur mesure", available: true },
  { id: "live_chat", name: "ElooGo Live", desc: "Messagerie clients, chat intégrable, e-mails et suivi des échanges", available: true },
] as const;

/** Sector-specific roles (permissions live in the database, table role_permissions). */
export const SECTOR_ROLES: Record<string, { id: string; label: string }[]> = {
  restaurant: [
    { id: "owner", label: "Propriétaire" },
    { id: "manager", label: "Manager" },
    { id: "cashier", label: "Caissier" },
    { id: "waiter", label: "Serveur" },
    { id: "kitchen", label: "Cuisine" },
    { id: "driver", label: "Livreur" },
  ],
  school: [
    { id: "owner", label: "Propriétaire" }, { id: "director", label: "Directeur" }, { id: "teacher", label: "Enseignant" },
    { id: "accountant", label: "Comptable" }, { id: "secretary", label: "Secrétaire" },
  ],
  clinic: [
    { id: "owner", label: "Propriétaire" }, { id: "admin", label: "Administrateur" }, { id: "doctor", label: "Médecin" },
    { id: "nurse", label: "Infirmier" }, { id: "reception", label: "Accueil" }, { id: "accountant", label: "Comptable" },
  ],
  hotel: [
    { id: "owner", label: "Propriétaire" }, { id: "manager", label: "Manager" }, { id: "reception", label: "Réception" },
    { id: "housekeeping", label: "Ménage" }, { id: "accountant", label: "Comptable" },
  ],
  construction: [
    { id: "owner", label: "Propriétaire" }, { id: "manager", label: "Manager" }, { id: "site_manager", label: "Chef de chantier" },
    { id: "sales", label: "Commercial" }, { id: "accountant", label: "Comptable" },
  ],
  commerce: [
    { id: "owner", label: "Propriétaire" }, { id: "manager", label: "Manager" }, { id: "seller", label: "Vendeur" },
    { id: "stock", label: "Magasinier" }, { id: "driver", label: "Livreur" }, { id: "accountant", label: "Comptable" },
  ],
  live_chat: [
    { id: "owner", label: "Propriétaire" }, { id: "manager", label: "Responsable du support" }, { id: "agent", label: "Agent support" },
  ],
  fashion: [
    { id: "owner", label: "Propriétaire" }, { id: "manager", label: "Responsable d’atelier" },
    { id: "designer", label: "Styliste / modéliste" }, { id: "tailor", label: "Couturier / couturière" },
    { id: "sales", label: "Conseiller commercial" }, { id: "stock", label: "Gestionnaire des tissus" },
    { id: "driver", label: "Livreur" }, { id: "accountant", label: "Comptable" },
  ],
};

export function roleLabel(sector: string, role: string) {
  return SECTOR_ROLES[sector]?.find((r) => r.id === role)?.label ?? role;
}

export type NavItem = { to: string; key: string; label: string; icon: LucideIcon; perm: string; module: string };

/** Modules contribute navigation. A module shows only when enabled on the tenant and allowed by permission. */
export const NAV: NavItem[] = [
  { to: "", key: "dashboard", label: "Tableau de bord", icon: LayoutDashboard, perm: "dashboard.view", module: "core" },
  { to: "orders", key: "orders", label: "Commandes", icon: Receipt, perm: "orders.view", module: "restaurant" },
  { to: "cash", key: "cash", label: "Caisse", icon: Wallet, perm: "cash.manage", module: "restaurant" },
  { to: "attendance", key: "attendance", label: "Présences & absences", icon: ClipboardCheck, perm: "rec.attendance", module: "school" },
  { to: "school", key: "school-management", label: "Gestion scolaire", icon: School, perm: "school.manage", module: "school" },
  { to: "orders", key: "commerce-orders", label: "Commandes clients", icon: Receipt, perm: "orders.view", module: "commerce" },
  { to: "kitchen", key: "kitchen", label: "Écran cuisine", icon: ChefHat, perm: "kitchen.view", module: "restaurant" },
  { to: "menu", key: "menu", label: "Menu", icon: UtensilsCrossed, perm: "menu.manage", module: "restaurant" },
  { to: "ingredients", key: "ingredients", label: "Stock & recettes", icon: Boxes, perm: "inventory.manage", module: "restaurant" },
  { to: "reservations", key: "reservations", label: "Réservations", icon: CalendarDays, perm: "reservations.manage", module: "restaurant" },
  { to: "customers", key: "customers", label: "Clients & fidélité", icon: Users, perm: "customers.view", module: "restaurant" },
  { to: "delivery", key: "delivery", label: "Livraison", icon: Bike, perm: "delivery.manage", module: "delivery" },
  { to: "driver", key: "driver", label: "Mes livraisons", icon: Navigation, perm: "delivery.drive", module: "delivery" },
  { to: "deliberation", key: "deliberation", label: "Délibérations", icon: ScrollText, perm: "rec.deliberation", module: "school" },
  { to: "site", key: "site", label: "Site public", icon: Globe, perm: "site.edit", module: "sites" },
  { to: "reviews", key: "reviews", label: "Avis clients", icon: Star, perm: "site.edit", module: "core" },
  { to: "marketing", key: "marketing", label: "Promos & avis", icon: Megaphone, perm: "marketing.manage", module: "marketing" },
  { to: "social", key: "social", label: "Réseaux sociaux", icon: Share2, perm: "settings.manage", module: "core" },
  { to: "messages", key: "messages", label: "Messagerie", icon: MessageSquareText, perm: "messages.view", module: "core" },
  { to: "customer-email", key: "customer-email", label: "E-mails clients", icon: MessageSquareText, perm: "messages.manage", module: "core" },
  { to: "communication-settings", key: "communication-settings", label: "Identité des communications", icon: Settings2, perm: "messages.manage", module: "core" },
  { to: "live-messages", key: "live-messages", label: "Messages & crédits", icon: Wallet, perm: "billing.manage", module: "core" },
  { to: "chat-clients", key: "customer-chat", label: "Chat clients", icon: MessageCircle, perm: "messages.manage", module: "core" },
  { to: "team", key: "team", label: "Équipe", icon: UserCog, perm: "team.manage", module: "core" },
  { to: "finance", key: "finance", label: "Finance", icon: Wallet, perm: "billing.manage", module: "core" },
  { to: "domains", key: "domains", label: "Domaines", icon: Link2, perm: "settings.manage", module: "core" },
  { to: "billing", key: "billing", label: "Abonnement", icon: CreditCard, perm: "billing.manage", module: "core" },
  { to: "audit", key: "audit", label: "Journal d'audit", icon: ScrollText, perm: "audit.view", module: "core" },
  { to: "settings", key: "settings", label: "Paramètres", icon: Settings, perm: "settings.manage", module: "core" },
];

/** Choose the most useful mobile destinations for the current sector without relying on registry sort order. */
const BOTTOM_NAV_PRIORITY: Record<string, string[]> = {
  // IDs below must match NAV keys or generic KINDS IDs exactly. Missing/disabled
  // modules are skipped and bottomNavFor fills the remaining slots from allowed items.
  restaurant: ["dashboard", "orders", "kitchen", "menu", "reservations", "cash", "delivery"],
  commerce: ["dashboard", "commerce-orders", "product", "stock", "sale", "delivery"],
  fashion: ["dashboard", "commerce-orders", "product", "custom_order", "measurement", "fitting"],
  school: ["dashboard", "student", "attendance", "class", "grade", "fee", "deliberation"],
  clinic: ["dashboard", "appointment", "patient", "consultation", "prescription"],
  hotel: ["dashboard", "booking", "room", "housekeeping", "invoice", "payment"],
  construction: ["dashboard", "project", "material", "site_report", "expense", "quote", "material_movement"],
  live_chat: ["dashboard", "customer-chat", "customer-email", "live-messages", "team"],
};

export function bottomNavFor<T extends { key: string }>(items: T[], sector: string, limit = 4): T[] {
  const priorities = BOTTOM_NAV_PRIORITY[sector] ?? ["dashboard", "orders", "site", "settings"];
  const selected: T[] = [];
  const add = (item: T | undefined) => {
    if (item && !selected.some((entry) => entry.key === item.key) && selected.length < limit) selected.push(item);
  };
  for (const key of priorities) add(items.find((item) => item.key === key));
  for (const item of items) add(item);
  return selected;
}

/** Full navigation for a tenant: fixed items + generic record kinds of enabled modules. */
export function navFor(sector: string, modules: string[]): (NavItem & { group: string })[] {
  if (sector === "live_chat") {
    const dedicated = new Set(["dashboard", "customer-chat", "customer-email", "communication-settings", "live-messages", "team", "domains", "billing", "settings"]);
    return NAV.filter((n) => dedicated.has(n.key) && (n.module === "core" || modules.includes(n.module)))
      .map((n) => ({ ...n, group: n.key === "billing" || n.key === "settings" || n.key === "team" || n.key === "communication-settings" || n.key === "domains" || n.key === "social" ? "Gestion" : "Messagerie" }));
  }
  const socialEligible = ["commerce", "fashion", "restaurant", "hotel", "construction"].includes(sector);
  const fixed = NAV.filter((n) => (n.key !== "social" || socialEligible) && (n.module === "core" || modules.includes(n.module) || ((sector === "commerce" || sector === "fashion") && n.module === "delivery")));
  const head = fixed.filter((n) => !["site", "reviews", "marketing", "social", "team", "finance", "domains", "billing", "audit", "settings"].includes(n.key)).map((n) => ({ ...n, group: "Activité" }));
  const tail = fixed.filter((n) => ["site", "reviews", "marketing", "social", "team", "finance", "domains", "billing", "audit", "settings"].includes(n.key)).map((n) => ({ ...n, group: "Gestion" }));
  const kinds = kindsFor(sector, modules).filter((k) => !k.dedicatedRoute).map((k) => ({
    to: `m/${k.id}`, key: k.id, label: k.label, icon: k.icon, perm: `rec.${k.id}`, module: k.module,
    group: k.module === "crm" ? "CRM & finances" : k.module === "cms" ? "Contenu du site" : "Activité",
  }));
  const order = ["Activité", "CRM & finances", "Contenu du site", "Gestion"];
  return [...head, ...kinds, ...tail].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
}

export function can(perms: string[] | undefined, perm: string) {
  if (!perms) return false;
  return perms.includes("*") || perms.includes(perm);
}

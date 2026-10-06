import {
  LayoutDashboard, Receipt, ChefHat, UtensilsCrossed, CalendarDays, Users, Bike, Navigation,
  Globe, Megaphone, UserCog, CreditCard, ScrollText, Settings, type LucideIcon,
} from "lucide-react";

/** Sectors the platform can host. Only "available" ones can be created today. */
export const SECTORS = [
  { id: "restaurant", name: "Restaurant", desc: "Menu, commandes, livraison suivie, réservations", available: true },
  { id: "school", name: "École", desc: "Élèves, classes, notes, paiements", available: false },
  { id: "clinic", name: "Clinique", desc: "Patients, rendez-vous, dossiers", available: false },
  { id: "hotel", name: "Hôtel", desc: "Chambres, réservations, check-in", available: false },
  { id: "construction", name: "BTP", desc: "Chantiers, devis, équipes", available: false },
  { id: "commerce", name: "Commerce", desc: "Produits, stock, commandes", available: false },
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
};

export function roleLabel(sector: string, role: string) {
  return SECTOR_ROLES[sector]?.find((r) => r.id === role)?.label ?? role;
}

export type NavItem = { to: string; key: string; label: string; icon: LucideIcon; perm: string; module: string };

/** Modules contribute navigation. A module shows only when enabled on the tenant and allowed by permission. */
export const NAV: NavItem[] = [
  { to: "", key: "dashboard", label: "Tableau de bord", icon: LayoutDashboard, perm: "dashboard.view", module: "core" },
  { to: "orders", key: "orders", label: "Commandes", icon: Receipt, perm: "orders.view", module: "restaurant" },
  { to: "kitchen", key: "kitchen", label: "Écran cuisine", icon: ChefHat, perm: "kitchen.view", module: "restaurant" },
  { to: "menu", key: "menu", label: "Menu", icon: UtensilsCrossed, perm: "menu.manage", module: "restaurant" },
  { to: "reservations", key: "reservations", label: "Réservations", icon: CalendarDays, perm: "reservations.manage", module: "restaurant" },
  { to: "customers", key: "customers", label: "Clients & fidélité", icon: Users, perm: "customers.view", module: "restaurant" },
  { to: "delivery", key: "delivery", label: "Livraison", icon: Bike, perm: "delivery.manage", module: "delivery" },
  { to: "driver", key: "driver", label: "Mes livraisons", icon: Navigation, perm: "delivery.drive", module: "delivery" },
  { to: "site", key: "site", label: "Site public", icon: Globe, perm: "site.edit", module: "sites" },
  { to: "marketing", key: "marketing", label: "Promos & avis", icon: Megaphone, perm: "marketing.manage", module: "marketing" },
  { to: "team", key: "team", label: "Équipe", icon: UserCog, perm: "team.manage", module: "core" },
  { to: "billing", key: "billing", label: "Abonnement", icon: CreditCard, perm: "billing.manage", module: "core" },
  { to: "audit", key: "audit", label: "Journal d'audit", icon: ScrollText, perm: "audit.view", module: "core" },
  { to: "settings", key: "settings", label: "Paramètres", icon: Settings, perm: "settings.manage", module: "core" },
];

export function can(perms: string[] | undefined, perm: string) {
  if (!perms) return false;
  return perms.includes("*") || perms.includes(perm);
}

// i18n architecture: French is the source language; add locales by extending DICTS.
const fr = {
  "nav.dashboard": "Tableau de bord",
  "nav.orders": "Commandes",
  "nav.kitchen": "Écran cuisine",
  "nav.menu": "Menu",
  "nav.reservations": "Réservations",
  "nav.customers": "Clients",
  "nav.delivery": "Livraison",
  "nav.driver": "Mes livraisons",
  "nav.site": "Site public",
  "nav.marketing": "Promos & avis",
  "nav.team": "Équipe",
  "nav.billing": "Abonnement",
  "nav.audit": "Journal d'audit",
  "nav.settings": "Paramètres",
  "status.received": "Reçue",
  "status.preparing": "En préparation",
  "status.ready": "Prête",
  "status.out_for_delivery": "En route",
  "status.delivered": "Livrée",
  "status.completed": "Terminée",
  "status.cancelled": "Annulée",
  "type.dine_in": "Sur place",
  "type.takeaway": "À emporter",
  "type.delivery": "Livraison",
  "res.pending": "En attente",
  "res.confirmed": "Confirmée",
  "res.seated": "Installés",
  "res.completed": "Terminée",
  "res.cancelled": "Annulée",
  "res.no_show": "Absent",
} as const;

const en: Partial<Record<keyof typeof fr, string>> = {
  "nav.dashboard": "Dashboard", "nav.orders": "Orders", "nav.kitchen": "Kitchen display", "nav.menu": "Menu",
  "nav.reservations": "Reservations", "nav.customers": "Customers", "nav.delivery": "Delivery", "nav.driver": "My deliveries",
  "nav.site": "Public website", "nav.marketing": "Promotions & reviews", "nav.team": "Team", "nav.billing": "Subscription",
  "nav.audit": "Audit log", "nav.settings": "Settings",
  "status.received": "Received", "status.preparing": "Preparing", "status.ready": "Ready",
  "status.out_for_delivery": "Out for delivery", "status.delivered": "Delivered", "status.completed": "Completed", "status.cancelled": "Cancelled",
  "type.dine_in": "Dine-in", "type.takeaway": "Takeaway", "type.delivery": "Delivery",
  "res.pending": "Pending", "res.confirmed": "Confirmed", "res.seated": "Seated", "res.completed": "Completed", "res.cancelled": "Cancelled", "res.no_show": "No-show",
};

export type TKey = keyof typeof fr;
const DICTS: Record<string, Partial<Record<TKey, string>>> = { fr, en };

export function t(key: TKey | string, locale = "fr"): string {
  return (DICTS[locale] as Record<string, string>)?.[key] ?? (fr as Record<string, string>)[key] ?? key;
}

export function formatMoney(amount: number, currency = "XOF", locale = "fr") {
  try {
    return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : locale, {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "XOF" || currency === "XAF" ? 0 : 2,
    }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

export function formatDateTime(d: string | Date, locale = "fr", timeZone?: string) {
  return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : locale, {
    dateStyle: "short",
    timeStyle: "short",
    timeZone,
  }).format(new Date(d));
}

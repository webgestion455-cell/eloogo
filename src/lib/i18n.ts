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

export type TKey = keyof typeof fr;
const DICTS: Record<string, Partial<Record<TKey, string>>> = { fr };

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

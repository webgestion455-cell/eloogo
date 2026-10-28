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
  "status.paid": "Payé",
  "status.unpaid": "Non payé",
  "status.partially_paid": "Partiellement payé",
  "status.pending": "En attente",
  "status.processing": "En cours",
  "status.approved": "Approuvé",
  "status.rejected": "Rejeté",
  "status.failed": "Échoué",
  "status.active": "Actif",
  "status.inactive": "Inactif",
  "status.suspended": "Suspendu",
  "status.trialing": "En période d’essai",
  "status.past_due": "Paiement en retard",
  "status.expired": "Expiré",
  "status.draft": "Brouillon",
  "status.published": "Publié",
  "status.new": "Nouveau",
  "status.reviewing": "En examen",
  "status.shortlisted": "Présélectionné",
  "status.contacted": "Contacté",
  "status.accepted": "Accepté",
  "status.declined": "Refusé",
  "status.closed": "Clôturé",
  "status.refunded": "Remboursé",
  "status.uncollectible": "Irrécouvrable",
  "status.in_progress": "En cours",
  "status.open": "Ouvert",
  "status.resolved": "Résolu",
  "status.enabled": "Activé",
  "status.disabled": "Désactivé",
  "status.verified": "Vérifié",
  "status.unverified": "Non vérifié",
  "status.queued": "En file d’attente",
  "status.on_hold": "En pause",
  "status.returned": "Retourné",
  "status.shipped": "Expédié",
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
  "status.paid": "Paid", "status.unpaid": "Unpaid", "status.partially_paid": "Partially paid", "status.pending": "Pending", "status.processing": "Processing",
  "status.approved": "Approved", "status.rejected": "Rejected", "status.failed": "Failed", "status.active": "Active",
  "status.inactive": "Inactive", "status.suspended": "Suspended", "status.trialing": "Trial", "status.past_due": "Past due",
  "status.expired": "Expired", "status.draft": "Draft", "status.published": "Published", "status.new": "New",
  "status.reviewing": "Under review", "status.shortlisted": "Shortlisted", "status.contacted": "Contacted",
  "status.accepted": "Accepted", "status.declined": "Declined", "status.closed": "Closed", "status.refunded": "Refunded",
  "status.uncollectible": "Uncollectible", "status.in_progress": "In progress", "status.open": "Open", "status.resolved": "Resolved",
  "status.enabled": "Enabled", "status.disabled": "Disabled", "status.verified": "Verified", "status.unverified": "Unverified",
  "status.queued": "Queued", "status.on_hold": "On hold", "status.returned": "Returned", "status.shipped": "Shipped",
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


// Display-safe translation for status codes returned by APIs and database enums.
const STATUS_KEYS: Record<string, TKey> = {
  paid: "status.paid", paye: "status.paid", payee: "status.paid", "payé": "status.paid", "payée": "status.paid", unpaid: "status.unpaid", partially_paid: "status.partially_paid", partiallypaid: "status.partially_paid", payment_succeeded: "status.paid", payment_failed: "status.failed", awaiting_payment: "status.pending", pending_payment: "status.pending", pending: "status.pending", processing: "status.processing",
  approved: "status.approved", rejected: "status.rejected", failed: "status.failed", active: "status.active",
  inactive: "status.inactive", suspended: "status.suspended", trialing: "status.trialing", past_due: "status.past_due",
  expired: "status.expired", draft: "status.draft", published: "status.published", new: "status.new",
  reviewing: "status.reviewing", shortlisted: "status.shortlisted", contacted: "status.contacted", accepted: "status.accepted",
  declined: "status.declined", closed: "status.closed", refunded: "status.refunded", uncollectible: "status.uncollectible",
  in_progress: "status.in_progress", open: "status.open", resolved: "status.resolved", enabled: "status.enabled",
  disabled: "status.disabled", verified: "status.verified", unverified: "status.unverified", queued: "status.queued",
  on_hold: "status.on_hold", returned: "status.returned", shipped: "status.shipped", cancelled: "status.cancelled",
  canceled: "status.cancelled", completed: "status.completed", received: "status.received", preparing: "status.preparing",
  ready: "status.ready", delivered: "status.delivered", out_for_delivery: "status.out_for_delivery",
};

export function statusText(value: unknown, locale = "fr"): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "—";
  const key = raw.toLowerCase().replace(/[ .-]+/g, "_");
  const translationKey = STATUS_KEYS[key];
  if (translationKey) return t(translationKey, locale);
  // Unknown codes are still presented as readable labels, never as machine enum syntax.
  return key.split("_").filter(Boolean).map((part) => part.charAt(0).toLocaleUpperCase(locale) + part.slice(1)).join(" ");
}

/** Remove database UUIDs and short hexadecimal implementation IDs from customer-facing copy. */
export function sanitizeTechnicalReferences(value: unknown, locale = "fr"): string {
  const replacement = locale.toLowerCase().startsWith("en") ? "internal reference" : "référence interne";
  return String(value ?? "")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi, replacement)
    .replace(/\b(?=[0-9a-f]{8}\b)(?=[0-9a-f]*[a-f])[0-9a-f]{8}\b/gi, replacement);
}

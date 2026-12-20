import type { ShopLang } from "./languages";

const LABELS: Record<string, { fr: string; en: string }> = {
  pending_payment: { fr: "En attente de paiement", en: "Awaiting payment" },
  paid: { fr: "Payée", en: "Paid" },
  confirmed: { fr: "Confirmée", en: "Confirmed" },
  processing: { fr: "En préparation", en: "Being prepared" },
  packed: { fr: "Emballée", en: "Packed" },
  shipped: { fr: "Expédiée", en: "Shipped" },
  in_transit: { fr: "En cours de livraison", en: "In transit" },
  out_for_delivery: { fr: "En cours de livraison", en: "Out for delivery" },
  delivered: { fr: "Livrée", en: "Delivered" },
  completed: { fr: "Terminée", en: "Completed" },
  cancelled: { fr: "Annulée", en: "Cancelled" },
  refunded: { fr: "Remboursée", en: "Refunded" },
  disputed: { fr: "Litige en cours", en: "In dispute" },
};
export function statusLabel(status: string, lang: ShopLang): string {
  return LABELS[status]?.[lang] ?? status.replace(/_/g, " ");
}

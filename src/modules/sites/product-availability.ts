export type ProductAvailability = {
  available: boolean;
  label: string;
  quantity: number | null;
};

/**
 * A public catalogue must never promise availability when inventory says otherwise.
 * Legacy records without stock information are marked as requiring confirmation.
 */
export function getProductAvailability(data: Record<string, unknown> | null | undefined): ProductAvailability {
  const status = String(data?.status ?? "").trim().toLocaleLowerCase("fr");
  const rawQuantity = data?.quantity;
  const parsedQuantity = rawQuantity === null || rawQuantity === undefined || String(rawQuantity).trim() === ""
    ? null
    : Number(String(rawQuantity).replace(",", "."));
  const quantity = parsedQuantity !== null && Number.isFinite(parsedQuantity) && parsedQuantity >= 0
    ? Math.floor(parsedQuantity)
    : null;

  if (status.includes("archiv")) return { available: false, label: "Produit archivé", quantity };
  if (status.includes("rupture") || quantity === 0) {
    return { available: false, label: "Rupture de stock", quantity };
  }
  if (quantity !== null && quantity > 0) return { available: true, label: "Disponible", quantity };
  if (status === "en stock" || status === "disponible") {
    return { available: true, label: "Disponible", quantity: null };
  }
  return { available: false, label: "Disponibilité à confirmer", quantity: null };
}

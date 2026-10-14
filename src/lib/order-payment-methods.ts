export type OrderPaymentMethod = "cash" | "mobile_money" | "card" | "transfer";

export function resolveAvailableOrderPaymentMethods(
  configured: unknown,
  currency: string,
  providers: { card: boolean; mobile_money: boolean },
): OrderPaymentMethod[] {
  if (!Array.isArray(configured)) return [];
  const allowed = new Set<OrderPaymentMethod>(["cash", "mobile_money", "card", "transfer"]);
  const seen = new Set<string>();
  return configured.filter((value): value is OrderPaymentMethod => {
    if (typeof value !== "string" || !allowed.has(value as OrderPaymentMethod) || seen.has(value)) return false;
    seen.add(value);
    if (value === "card") return providers.card;
    if (value === "mobile_money") return providers.mobile_money && currency.trim().toUpperCase() === "XOF";
    return true;
  });
}

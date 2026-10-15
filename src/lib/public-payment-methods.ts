export type PublicPaymentMethod = "cash" | "mobile_money" | "card" | "transfer";

export type PublicPaymentConfiguration = {
  requestedMethods: unknown;
  collectionMode: unknown;
  platformVisible: { card: boolean; mobile_money: boolean };
  platformConfigured: { card: boolean; mobile_money: boolean };
  tenantConfigured: { card: boolean; mobile_money: boolean };
  hasBankDetails: boolean;
};

/**
 * Keep the public checkout in sync with the methods the business enabled and
 * the payment gateways that are actually configured. Never advertise an online
 * provider that the server will reject at checkout.
 */
export function resolvePublicPaymentMethods(config: PublicPaymentConfiguration): PublicPaymentMethod[] {
  const requested = Array.isArray(config.requestedMethods)
    ? config.requestedMethods.filter((method): method is PublicPaymentMethod =>
        method === "cash" || method === "mobile_money" || method === "card" || method === "transfer")
    : [];
  const direct = config.collectionMode === "direct";

  return requested.filter((method) => {
    if (method === "cash") return true;
    if (method === "transfer") return config.hasBankDetails;
    if (method === "card") {
      return direct
        ? config.tenantConfigured.card
        : config.platformVisible.card && config.platformConfigured.card;
    }
    return direct
      ? config.tenantConfigured.mobile_money
      : config.platformVisible.mobile_money && config.platformConfigured.mobile_money;
  });
}

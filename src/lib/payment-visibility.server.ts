export type MethodKey = "card" | "paypal" | "mobile_money" | "stripe" | "fedapay" | "qospay";
export type VisibleMethods = Record<MethodKey, boolean>;

const ALL_METHODS_VISIBLE: VisibleMethods = { card: true, paypal: true, mobile_money: true, stripe: true, fedapay: true, qospay: true };
const NO_METHODS_VISIBLE: VisibleMethods = { card: false, paypal: false, mobile_money: false, stripe: false, fedapay: false, qospay: false };

/**
 * Resolve the platform's explicit payment-method configuration.
 * Missing configuration preserves the legacy default; explicit false always wins.
 */
export function resolveVisibleMethods(value: unknown): VisibleMethods {
  const pm = value && typeof value === "object" && !Array.isArray(value)
    ? value as Partial<Record<MethodKey, unknown>>
    : {};
  const card = pm.card !== false;
  const paypal = pm.paypal !== false;
  const mobileMoney = pm.mobile_money !== false;
  return {
    card,
    paypal,
    mobile_money: mobileMoney,
    // Provider-level flags override legacy category flags without breaking existing settings.
    stripe: pm.stripe === undefined ? card : pm.stripe === true,
    fedapay: pm.fedapay === undefined ? mobileMoney : pm.fedapay === true,\n    qospay: pm.qospay === undefined ? mobileMoney : pm.qospay === true,
  };
}

/** Super Admin can hide a payment method platform-wide (platform_settings.payment_methods). */
export async function visibleMethods(): Promise<VisibleMethods> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.from("platform_settings").select("payment_methods").eq("id", 1).maybeSingle();
    if (error) {
      console.error("Unable to load platform payment visibility settings", error.message);
      return NO_METHODS_VISIBLE;
    }
    return data ? resolveVisibleMethods(data.payment_methods) : ALL_METHODS_VISIBLE;
  } catch (error) {
    console.error("Unable to load platform payment visibility settings", error);
    // Fail closed on infrastructure errors: never expose methods based on stale/default assumptions.
    return NO_METHODS_VISIBLE;
  }
}

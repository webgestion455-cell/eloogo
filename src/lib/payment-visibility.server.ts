export type MethodKey = "paypal" | "fedapay" | "kkiapay";
export type VisibleMethods = Record<MethodKey, boolean>;

const ALL_METHODS_VISIBLE: VisibleMethods = { paypal: false, fedapay: false, kkiapay: false };
const NO_METHODS_VISIBLE: VisibleMethods = { paypal: false, fedapay: false, kkiapay: false };

/**
 * Resolve the platform's explicit payment-method configuration.
 * Missing configuration fails closed: a payment method must be explicitly enabled.
 */
export function resolveVisibleMethods(value: unknown): VisibleMethods {
  const pm = value && typeof value === "object" && !Array.isArray(value)
    ? value as Partial<Record<MethodKey, unknown>>
    : {};
  return {
    paypal: pm.paypal === true,
    fedapay: pm.fedapay === true,
    kkiapay: pm.kkiapay === true,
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

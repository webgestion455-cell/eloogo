export type MethodKey = "card" | "paypal" | "mobile_money" | "fedapay" | "kkiapay";
export type VisibleMethods = Record<MethodKey, boolean>;

const ALL_METHODS_VISIBLE: VisibleMethods = { card: false, paypal: false, mobile_money: false, fedapay: false, kkiapay: false };
const NO_METHODS_VISIBLE: VisibleMethods = { card: false, paypal: false, mobile_money: false, fedapay: false, kkiapay: false };

/** Resolve explicit provider visibility; FedaPay keeps legacy Mobile Money channel compatibility. */
export function resolveVisibleMethods(value: unknown): VisibleMethods {
  const pm = value && typeof value === "object" && !Array.isArray(value)
    ? value as Partial<Record<MethodKey, unknown>>
    : {};
  const mobileMoney = pm.mobile_money === true;
  return {
    card: pm.card === true,
    paypal: pm.paypal === true,
    mobile_money: mobileMoney,
    fedapay: pm.fedapay === undefined ? mobileMoney : pm.fedapay === true,
    kkiapay: pm.kkiapay === true,
  };
}

/** Super Admin controls platform-wide provider visibility. */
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
    return NO_METHODS_VISIBLE;
  }
}

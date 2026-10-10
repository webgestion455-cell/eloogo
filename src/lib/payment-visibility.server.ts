export type MethodKey = "card" | "paypal" | "mobile_money";

/** Super Admin can hide a payment method platform-wide (platform_settings.payment_methods). */
export async function visibleMethods(): Promise<Record<MethodKey, boolean>> {
  const all = { card: true, paypal: true, mobile_money: true };
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin.from("platform_settings").select("payment_methods").eq("id", 1).maybeSingle();
    const pm = (data?.payment_methods ?? {}) as Partial<Record<MethodKey, boolean>>;
    return { card: pm.card !== false, paypal: pm.paypal !== false, mobile_money: pm.mobile_money !== false };
  } catch { return all; }
}

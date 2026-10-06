import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Subscription checkout. Uses Stripe Checkout when STRIPE_SECRET_KEY is configured;
 * otherwise reports "not_configured" honestly (never simulates a payment).
 */
export const createSubscriptionCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), plan: z.enum(["pro", "business"]), cycle: z.enum(["monthly", "yearly"]), origin: z.string().url() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "billing.manage" });
    if (!allowed) throw new Error("forbidden");
    const key = process.env["STRIPE_SECRET_KEY"];
    if (!key) return { status: "not_configured" as const };
    const { data: plan } = await context.supabase.from("plans").select("name, price_monthly, price_yearly").eq("code", data.plan).single();
    if (!plan) throw new Error("invalid_plan");
    const amount = Math.round(Number(data.cycle === "yearly" ? plan.price_yearly : plan.price_monthly) * 100);
    const origin = new URL(data.origin).origin;
    const body = new URLSearchParams({
      mode: "subscription",
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "eur",
      "line_items[0][price_data][unit_amount]": String(amount),
      "line_items[0][price_data][recurring][interval]": data.cycle === "yearly" ? "year" : "month",
      "line_items[0][price_data][product_data][name]": `Vitrelo ${plan.name}`,
      client_reference_id: data.tenantId,
      "metadata[tenant_id]": data.tenantId, "metadata[plan]": data.plan, "metadata[cycle]": data.cycle,
      "subscription_data[metadata][tenant_id]": data.tenantId, "subscription_data[metadata][plan]": data.plan, "subscription_data[metadata][cycle]": data.cycle,
      success_url: `${origin}/paiement/succes?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/paiement/echec`,
    });
    const r = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": `${data.tenantId}-${data.plan}-${data.cycle}-${Math.floor(Date.now() / 60000)}` }, body,
    });
    const j = (await r.json()) as { url?: string; error?: { message: string } };
    if (!r.ok || !j.url) { console.error("stripe checkout", j.error?.message); throw new Error("payment_provider_error"); }
    return { status: "redirect" as const, url: j.url };
  });

export const paymentsConfigured = createServerFn({ method: "GET" }).handler(async () => ({ stripe: Boolean(process.env["STRIPE_SECRET_KEY"]) }));

/** Activates a plan for one paid period (or fulfils a domain order "dom:<id>") after a provider confirmed the payment (idempotent via payment_events). */
export async function activatePaidPeriod(opts: { eventId: string; provider: string; ref: string; amount: number; currency: string; payload: unknown; priceUsd?: number | null }) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { error: dup } = await db.from("payment_events").insert({ id: opts.eventId, type: `${opts.provider}.paid`, payload: opts.payload as never });
  if (dup) return false;
  if (opts.ref.startsWith("dom:")) {
    const { fulfillDomainOrder } = await import("./registrar.server");
    const paidUsd = opts.priceUsd ?? (opts.currency === "USD" ? opts.amount : null);
    const [, domainId, y] = opts.ref.split(":");
    return fulfillDomainOrder({ domainId: domainId ?? "", paymentRef: opts.eventId, paidUsd, years: Number(y) || 1 });
  }
  const [tenant, plan, cycle] = opts.ref.split(":");
  if (!tenant || !plan) return false;
  const end = new Date(Date.now() + (cycle === "yearly" ? 365 : 30) * 864e5).toISOString();
  await db.from("subscriptions").update({ plan_code: plan, status: "active", provider: opts.provider, provider_ref: opts.eventId, billing_cycle: cycle ?? "monthly", current_period_end: end, cancel_at_period_end: false }).eq("tenant_id", tenant);
  await db.from("tenants").update({ plan_code: plan }).eq("id", tenant);
  await db.from("invoices").insert({ tenant_id: tenant, provider_ref: opts.eventId, amount: opts.amount, currency: opts.currency, status: "payée", period_end: end });
  return true;
}

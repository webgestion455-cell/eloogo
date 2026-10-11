import { createFileRoute } from "@tanstack/react-router";

// Stripe webhook: signature verified (HMAC-SHA256, 5 min tolerance), events processed once (payment_events).
async function verify(body: string, header: string, secret: string) {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=") as [string, string]));
  const t = parts["t"]; const v1 = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!t || v1.length === 0 || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${t}.${body}`)));
  const hex = Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
  return v1.some((s) => s.length === hex.length && [...s].reduce((a, c, i) => a | (c.charCodeAt(0) ^ hex.charCodeAt(i)), 0) === 0);
}

export const Route = createFileRoute("/api/public/stripe-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["STRIPE_WEBHOOK_SECRET"];
        if (!secret) return new Response("not configured", { status: 503 });
        const body = await request.text();
        if (!(await verify(body, request.headers.get("stripe-signature") ?? "", secret))) return new Response("bad signature", { status: 400 });
        const ev = JSON.parse(body) as { id: string; type: string; data: { object: Record<string, any> } };
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { error: dup } = await db.from("payment_events").insert({ id: ev.id, type: ev.type, payload: ev as never });
        if (dup) return new Response("ok"); // already processed
        const o = ev.data.object;
        const meta = (o.metadata ?? o.subscription_details?.metadata ?? {}) as Record<string, string>;
        const tenant = meta["tenant_id"];
        if (ev.type === "checkout.session.completed" && meta["domain_id"] && o.payment_status === "paid") {
          const { fulfillDomainOrder } = await import("@/lib/registrar.server");
          await fulfillDomainOrder({ domainId: meta["domain_id"], paymentRef: ev.id, paidUsd: Number(o.amount_total ?? 0) / 100, years: Number(meta["years"]) || 1 });
        } else if (ev.type === "checkout.session.completed" && tenant && meta["plan"]) {
          await db.from("subscriptions").update({ plan_code: meta["plan"], status: "active", provider: "stripe", provider_ref: o.subscription, billing_cycle: meta["cycle"] ?? "monthly", cancel_at_period_end: false }).eq("tenant_id", tenant);
          await db.from("tenants").update({ plan_code: meta["plan"] }).eq("id", tenant);
        } else if (ev.type === "invoice.paid" || ev.type === "invoice.payment_failed") {
          const t = tenant ?? o.lines?.data?.[0]?.metadata?.tenant_id;
          if (t) {
            await db.from("invoices").upsert({ tenant_id: t, provider_ref: o.id, amount: (o.amount_paid || o.amount_due) / 100, currency: String(o.currency).toUpperCase(), status: ev.type === "invoice.paid" ? "payée" : "échouée", hosted_url: o.hosted_invoice_url, period_end: o.period_end ? new Date(o.period_end * 1000).toISOString() : null }, { onConflict: "provider_ref" });
            await db.from("subscriptions").update({ status: ev.type === "invoice.paid" ? "active" : "past_due", ...(o.period_end ? { current_period_end: new Date(o.lines?.data?.[0]?.period?.end * 1000 || o.period_end * 1000).toISOString() } : {}) }).eq("tenant_id", t);
          }
        } else if (ev.type === "customer.subscription.updated" && tenant) {
          await db.from("subscriptions").update({ cancel_at_period_end: Boolean(o.cancel_at_period_end), current_period_end: new Date(o.current_period_end * 1000).toISOString() }).eq("tenant_id", tenant);
        } else if (ev.type === "customer.subscription.deleted" && tenant) {
          await db.from("subscriptions").update({ status: "canceled", plan_code: "essentiel" }).eq("tenant_id", tenant);
          await db.from("tenants").update({ plan_code: "essentiel" }).eq("id", tenant);
        }
        return new Response("ok");
      },
    },
  },
});

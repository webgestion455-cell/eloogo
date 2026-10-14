import { createFileRoute } from "@tanstack/react-router";
import { fromStripeMinorUnits, toStripeMinorUnits } from "@/lib/stripe-money";

async function verify(body: string, header: string, secret: string) {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=") as [string, string]));
  const t = parts["t"];
  const v1 = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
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
        if (dup) {
          if (dup.code === "23505") return new Response("ok");
          console.error("Stripe event persistence failed:", dup);
          return new Response("retry", { status: 500 });
        }

        const o = ev.data.object;
        const meta = (o.metadata ?? o.subscription_details?.metadata ?? {}) as Record<string, string>;
        const tenant = meta["tenant_id"];

        const retry = async (message: string) => {
          console.error(message);
          await db.from("payment_events").delete().eq("id", ev.id);
          return new Response("retry", { status: 500 });
        };

        // CAS COMMANDE CLIENT
        if ((ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") && meta["type"] === "order" && meta["order_id"] && o.payment_status === "paid") {
          const { data: order, error: orderError } = await db
            .from("orders")
            .select("id, number, tenant_id, total, commission_amount, net_amount, commission_rate, payment_mode, tracking_token, tenant:tenants(currency)")
            .eq("id", meta["order_id"])
            .maybeSingle();
          if (orderError || !order) return retry("Stripe order lookup failed");
          const orderTenant = order.tenant as { currency?: string } | null;
          const expectedCurrency = String(orderTenant?.currency || "XOF").toUpperCase();
          const receivedCurrency = String(o.currency || "").toUpperCase();
          const expectedAmount = toStripeMinorUnits(Number(order.total), expectedCurrency);
          if (meta["tenant_id"] !== order.tenant_id || meta["token"] !== order.tracking_token
            || receivedCurrency !== expectedCurrency || Number(o.amount_total) !== expectedAmount) {
            console.error("Stripe order payment mismatch; manual review required:", {
              orderId: order.id, expectedCurrency, receivedCurrency, expectedAmount, receivedAmount: o.amount_total,
            });
            const { error: reviewError } = await db.from("orders").update({
              payment_status: "review", payment_reference: "stripe_" + String(o.id), updated_at: new Date().toISOString(),
            }).eq("id", order.id).neq("payment_status", "paid");
            if (reviewError) return retry("Stripe order mismatch review update failed");
            return new Response("ok");
          }

          const { error: orderUpdateError } = await db.from("orders").update({
            payment_status: "paid",
            payment_reference: `stripe_${o.id}`,
            updated_at: new Date().toISOString(),
          }).eq("id", order.id);
          if (orderUpdateError) return retry("Stripe order update failed");

          if (order.payment_mode === "platform") {
            const incomeRef = `stripe_${o.id}`;
            const { data: existingIncome, error: incomeLookupError } = await db
              .from("ledger_entries")
              .select("id")
              .eq("reference", incomeRef)
              .maybeSingle();
            if (incomeLookupError) return retry("Stripe ledger lookup failed");

            if (!existingIncome) {
              const { error: incomeError } = await db.from("ledger_entries").insert({
                tenant_id: order.tenant_id,
                kind: "income",
                amount: order.net_amount || order.total,
                currency: String(o.currency || "EUR").toUpperCase(),
                method: "card",
                reference: incomeRef,
                label: `Encaissement carte commande #${order.number} (net commission)`,
                reconciled: true,
                occurred_at: new Date().toISOString(),
              });
              if (incomeError) return retry("Stripe income ledger write failed");
            }
          }
        } else if ((ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") && meta["domain_id"] && o.payment_status === "paid") {
          const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
          const { data: domain, error: domainError } = await db.from("domains").select("id, tenant_id, price, status").eq("id", meta["domain_id"]).maybeSingle();
          if (domainError || !domain) return retry("Stripe domain lookup failed");
          const paidUsd = Number(o.amount_total ?? 0) / 100;
          if ((meta["tenant_id"] && meta["tenant_id"] !== domain.tenant_id)
            || String(o.currency ?? "").toUpperCase() !== "USD"
            || Math.abs(Number(domain.price) - paidUsd) > 0.01) {
            console.error("Stripe domain payment mismatch; manual refund/review required:", { domainId: domain.id, expected: domain.price, paidUsd, currency: o.currency });
            await db.from("domains").update({ status: "failed_refund", payment_ref: ev.id }).eq("id", domain.id).eq("status", "awaiting_payment");
            return new Response("ok");
          }
          const { fulfillDomainOrder } = await import("@/lib/registrar.server");
          await fulfillDomainOrder({ domainId: meta["domain_id"], paymentRef: ev.id, paidUsd, years: Number(meta["years"]) || 1 });
        } else if ((ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") && tenant && meta["plan"]) {
          const { error: subError } = await db.from("subscriptions").update({ plan_code: meta["plan"], status: "active", provider: "stripe", provider_ref: o.subscription, billing_cycle: meta["cycle"] ?? "monthly", cancel_at_period_end: false }).eq("tenant_id", tenant);
          if (subError) return retry("Stripe subscription update failed");
          const { error: tenantError } = await db.from("tenants").update({ plan_code: meta["plan"] }).eq("id", tenant);
          if (tenantError) return retry("Stripe tenant plan update failed");
        } else if ((ev.type === "checkout.session.async_payment_failed" || ev.type === "checkout.session.expired") && meta["type"] === "order" && meta["order_id"]) {
          const status = ev.type === "checkout.session.expired" ? "cancelled" : "failed";
          const { error: statusError } = await db.from("orders").update({ payment_status: status, updated_at: new Date().toISOString() })
            .eq("id", meta["order_id"]).eq("tracking_token", meta["token"]).neq("payment_status", "paid");
          if (statusError) return retry("Stripe failed/expired payment status update failed");
        } else if (ev.type === "invoice.paid" || ev.type === "invoice.payment_failed") {
          const t = tenant ?? o.lines?.data?.[0]?.metadata?.tenant_id ?? o.parent?.subscription_details?.metadata?.tenant_id;
          if (t) {
            const { error: invoiceError } = await db.from("invoices").upsert({
              tenant_id: t, provider_ref: o.id,
              amount: fromStripeMinorUnits(Number(o.amount_paid ?? o.amount_due ?? 0), String(o.currency)),
              currency: String(o.currency).toUpperCase(),
              status: ev.type === "invoice.paid" ? "payée" : "échouée",
              hosted_url: o.hosted_invoice_url,
              period_end: o.period_end ? new Date(o.period_end * 1000).toISOString() : null,
            }, { onConflict: "provider_ref" });
            if (invoiceError) return retry("Stripe invoice status reconciliation failed");
            const { error: subscriptionError } = await db.from("subscriptions").update({
              status: ev.type === "invoice.paid" ? "active" : "past_due",
              ...(o.period_end ? { current_period_end: new Date((o.lines?.data?.[0]?.period?.end || o.period_end) * 1000).toISOString() } : {}),
            }).eq("tenant_id", t);
            if (subscriptionError) return retry("Stripe subscription invoice status reconciliation failed");
          }
        }
        return new Response("ok");
      },
    },
  },
});

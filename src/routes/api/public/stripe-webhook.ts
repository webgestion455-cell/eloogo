import { createFileRoute } from "@tanstack/react-router";
import { fromStripeMinorUnits, toStripeMinorUnits } from "@/lib/stripe-money";

export async function verify(body: string, header: string, secret: string) {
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

        // CAS COMMANDE CLIENT
        if (ev.type === "checkout.session.completed" && meta["type"] === "order" && meta["order_id"] && o.payment_status === "paid") {
          const retry = async (message: string) => {
            console.error(message);
            await db.from("payment_events").delete().eq("id", ev.id);
            return new Response("retry", { status: 500 });
          };

          const { data: order, error: orderError } = await db
            .from("orders")
            .select("id, number, tenant_id, total, commission_amount, net_amount, commission_rate, payment_mode")
            .eq("id", meta["order_id"])
            .maybeSingle();
          if (orderError || !order) return retry("Stripe order lookup failed");

          const { data: orderTenant, error: orderTenantError } = await db.from("tenants")
            .select("currency,name")
            .eq("id", order.tenant_id)
            .maybeSingle();
          if (orderTenantError || !orderTenant) return retry("Stripe order currency lookup failed");
          const expectedCurrency = String(orderTenant.currency ?? "XOF").toUpperCase();
          const paidCurrency = String(o.currency ?? "").toUpperCase();
          const paidMinor = Number(o.amount_total);
          const expectedMinor = toStripeMinorUnits(Number(order.total), expectedCurrency);
          if (paidCurrency !== expectedCurrency || !Number.isFinite(paidMinor) || Math.round(paidMinor) !== expectedMinor) {
            console.error("Stripe order payment amount/currency mismatch:", { orderId: order.id, expectedCurrency, paidCurrency, expectedMinor, paidMinor });
            await db.rpc("notify_platform_admins", {
              p_event_key: "platform.payment.order_amount_mismatch",
              p_title: "Paiement de commande à vérifier",
              p_body: `Commande #${order.number} chez ${String(orderTenant.name ?? "établissement").slice(0, 100)} : montant ou devise Stripe inattendu.`,
            });
            return new Response("payment amount mismatch");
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
                amount: order.net_amount ?? order.total,
                currency: String(o.currency || "EUR").toUpperCase(),
                method: "card",
                reference: incomeRef,
                label: `Encaissement carte commande #${order.number} (net commission)`,
                reconciled: true,
                occurred_at: new Date().toISOString(),
              });
              if (incomeError) return retry("Stripe income ledger write failed");
            }

            // ElooGo commission is accounted separately from the tenant net proceeds.
            const feeAmount = Number(order.commission_amount ?? 0);
            if (Number.isFinite(feeAmount) && feeAmount > 0) {
              const feeRef = incomeRef + "_fee";
              const { data: existingFee, error: feeLookupError } = await db.from("ledger_entries")
                .select("id").eq("reference", feeRef).maybeSingle();
              if (feeLookupError) return retry("Stripe commission ledger lookup failed");
              if (!existingFee) {
                const { error: feeError } = await db.from("ledger_entries").insert({
                  tenant_id: order.tenant_id,
                  kind: "fee",
                  amount: feeAmount,
                  currency: paidCurrency,
                  method: "card",
                  reference: feeRef,
                  label: "Commission ElooGo commande #" + order.number + " (" + order.commission_rate + "%)",
                  reconciled: true,
                  occurred_at: new Date().toISOString(),
                });
                if (feeError) return retry("Stripe commission ledger write failed");
              }
            }
          }
        } else if (
          (ev.type === "checkout.session.expired" || ev.type === "checkout.session.async_payment_failed") &&
          meta["type"] === "order" && meta["order_id"]
        ) {
          // Expiration/échec de la session = tentative échouée, pas commande payée ni commande supprimée.
          const { error: failureError } = await db.from("orders").update({
            payment_status: "failed",
            updated_at: new Date().toISOString(),
          }).eq("id", meta["order_id"]).eq("payment_reference", String(o.id ?? "")).neq("payment_status", "paid").neq("status", "cancelled");
          if (failureError) {
            await db.from("payment_events").delete().eq("id", ev.id);
            console.error("Stripe order payment failure update failed:", failureError);
            return new Response("retry", { status: 500 });
          }
        } else if (ev.type === "checkout.session.completed" && meta["domain_id"] && o.payment_status === "paid") {
          const { fulfillDomainOrder } = await import("@/lib/registrar.server");
          const domainCurrency = String(o.currency ?? "").toUpperCase();
          if (domainCurrency !== "USD") {
            console.error("Stripe domain payment rejected due to unexpected currency:", domainCurrency, meta["domain_id"]);
            await db.rpc("notify_platform_admins", { p_event_key: "platform.payment.domain_currency_mismatch", p_title: "Paiement de domaine à vérifier", p_body: `Devise Stripe inattendue pour le domaine ${String(meta["domain_id"]).slice(0, 36)}.` });
          } else {
            await fulfillDomainOrder({ domainId: meta["domain_id"], paymentRef: ev.id, paidAmount: Number(o.amount_total ?? 0) / 100, currency: "USD", years: Number(meta["years"]) || 1 });
          }
        } else if (ev.type === "checkout.session.completed" && tenant && meta["plan"] && o.payment_status === "paid") {
          const { error: subscriptionError } = await db.from("subscriptions").upsert({
            tenant_id: tenant, plan_code: meta["plan"], status: "active", provider: "stripe", provider_ref: o.subscription,
            billing_cycle: meta["cycle"] ?? "monthly", cancel_at_period_end: false,
          }, { onConflict: "tenant_id" });
          const { error: tenantError } = await db.from("tenants").update({ plan_code: meta["plan"] }).eq("id", tenant);
          if (subscriptionError || tenantError) {
            console.error("Stripe subscription activation failed:", subscriptionError ?? tenantError);
            await db.from("payment_events").delete().eq("id", ev.id);
            return new Response("retry", { status: 500 });
          }
        } else if (ev.type === "invoice.paid" || ev.type === "invoice.payment_failed") {
          const t = tenant ?? o.lines?.data?.[0]?.metadata?.tenant_id;
          if (t) {
            const { data: existingInvoice, error: existingInvoiceError } = await db.from("invoices")
              .select("status")
              .eq("provider_ref", o.id)
              .maybeSingle();
            if (existingInvoiceError) {
              await db.from("payment_events").delete().eq("id", ev.id);
              return new Response("retry", { status: 500 });
            }
            // Stripe may deliver events out of order: a late failure must never downgrade a paid invoice.
            if (ev.type === "invoice.payment_failed" && existingInvoice?.status === "payée") {
              return new Response("ok");
            }
            const { error: invoiceError } = await db.from("invoices").upsert({
              tenant_id: t, provider_ref: o.id,
              amount: fromStripeMinorUnits(Number(o.amount_paid ?? o.amount_due ?? 0), String(o.currency)),
              currency: String(o.currency).toUpperCase(),
              status: ev.type === "invoice.paid" ? "payée" : "échouée",
              hosted_url: o.hosted_invoice_url,
              period_end: o.period_end ? new Date(o.period_end * 1000).toISOString() : null,
            }, { onConflict: "provider_ref" });
            if (invoiceError) {
              console.error("Stripe invoice upsert failed:", invoiceError);
              await db.from("payment_events").delete().eq("id", ev.id);
              return new Response("retry", { status: 500 });
            }
            const { error: subscriptionError } = await db.from("subscriptions").update({
              status: ev.type === "invoice.paid" ? "active" : "past_due",
              ...(o.period_end ? { current_period_end: new Date(o.lines?.data?.[0]?.period?.end * 1000 || o.period_end * 1000).toISOString() } : {}),
            }).eq("tenant_id", t);
            if (subscriptionError) {
              console.error("Stripe subscription invoice status update failed:", subscriptionError);
              await db.from("payment_events").delete().eq("id", ev.id);
              return new Response("retry", { status: 500 });
            }
          }
        }
        return new Response("ok");
      },
    },
  },
});

import { createFileRoute } from "@tanstack/react-router";
import { activatePaidPeriod } from "@/lib/activate-plan.server";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

async function valid(body: string, header: string, secret: string) {
  const p = Object.fromEntries(header.split(",").map((x) => x.split("=") as [string, string]));
  if (!p["t"] || !p["s"] || Math.abs(Date.now() / 1000 - Number(p["t"])) > 300) return false;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const hex = Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${p["t"]}.${body}`))), (b) => b.toString(16).padStart(2, "0")).join("");
  return hex.length === p["s"].length && [...hex].reduce((a, c, i) => a | (c.charCodeAt(0) ^ p["s"]!.charCodeAt(i)), 0) === 0;
}

export const Route = createFileRoute("/api/public/fedapay-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["FEDAPAY_WEBHOOK_SECRET"];
        if (!secret) return new Response("not configured", { status: 503 });
        const body = await request.text();
        if (!(await valid(body, request.headers.get("x-fedapay-signature") ?? "", secret))) {
          return new Response("bad signature", { status: 400 });
        }

        const ev = JSON.parse(body) as {
          name: string;
          entity: {
            id: number;
            amount: number;
            status: string;
            custom_metadata?: {
              type?: string;
              order_id?: string;
              tenant_id?: string;
              token?: string;
              payment_mode?: string;
              ref?: string;
              price_usd?: number;
              domain_id?: string;
              years?: number;
            };
          };
        };

        const eventMeta = ev.entity.custom_metadata ?? {};
        const eventName = String(ev.name ?? "").toLowerCase();
        if (["transaction.canceled", "transaction.cancelled", "transaction.declined", "transaction.failed"].includes(eventName)
          && eventMeta.type === "order" && eventMeta.order_id && eventMeta.token) {
          const eventId = "fedapay_" + ev.entity.id + "_" + eventName.replace(/[^a-z.]/g, "");
          const { error: eventError } = await db.from("payment_events").insert({
            id: eventId, type: eventName, payload: ev as never,
          });
          if (eventError) {
            if (eventError.code === "23505") return new Response("ok");
            console.error("FedaPay cancellation event persistence failed:", eventError);
            return new Response("retry", { status: 500 });
          }
          const { error: cancelError } = await db.rpc("mark_order_payment_cancelled", {
            p_order: eventMeta.order_id, p_tracking_token: eventMeta.token,
          });
          if (cancelError) {
            await db.from("payment_events").delete().eq("id", eventId);
            console.error("FedaPay cancelled payment reconciliation failed:", cancelError);
            return new Response("retry", { status: 500 });
          }
          return new Response("ok");
        }

        if (ev.name === "transaction.approved") {
          const meta = ev.entity.custom_metadata ?? {};

          // CAS 1 : C'est le paiement d'une commande client.
          // Record the provider event first; on processing errors remove it so the
          // provider retry can safely resume. Ledger references are checked too.
          if (meta.type === "order" && meta.order_id) {
            const eventId = `fedapay_${ev.entity.id}`;
            const { error: eventError } = await db.from("payment_events").insert({
              id: eventId,
              type: "fedapay.transaction.approved.order",
              payload: ev as never,
            });
            if (eventError) {
              if (eventError.code === "23505") return new Response("ok");
              console.error("FedaPay event persistence failed:", eventError);
              return new Response("retry", { status: 500 });
            }

            const retry = async (message: string) => {
              console.error(message);
              await db.from("payment_events").delete().eq("id", eventId);
              return new Response("retry", { status: 500 });
            };

            const { data: order, error: orderError } = await db
              .from("orders")
              .select("id, number, tenant_id, total, commission_amount, net_amount, commission_rate, payment_mode, tracking_token, payment_status, status")
              .eq("id", meta.order_id)
              .maybeSingle();
            if (orderError || !order) return retry("FedaPay order lookup failed");
            if (meta.tenant_id !== order.tenant_id || meta.token !== order.tracking_token
              || String(ev.entity.status ?? "").toLowerCase() !== "approved"
              || Math.round(Number(ev.entity.amount)) !== Math.round(Number(order.total))) {
              console.error("FedaPay order payment mismatch; manual review required:", {
                orderId: order.id, expected: order.total, received: ev.entity.amount, tenantId: meta.tenant_id,
              });
              const { error: reviewError } = await db.from("orders").update({
                payment_status: "review", payment_reference: eventId, updated_at: new Date().toISOString(),
              }).eq("id", order.id).neq("payment_status", "paid");
              if (reviewError) return retry("FedaPay order mismatch review update failed");
              return new Response("ok");
            }

            const { error: updateError } = await db
              .from("orders")
              .update({
                payment_status: "paid",
                payment_reference: eventId,
                updated_at: new Date().toISOString(),
              })
              .eq("id", order.id);
            if (updateError) return retry("FedaPay order update failed");

            if (order.payment_mode === "platform") {
              const incomeRef = eventId;
              const { data: existingIncome, error: incomeLookupError } = await db
                .from("ledger_entries")
                .select("id")
                .eq("reference", incomeRef)
                .maybeSingle();
              if (incomeLookupError) return retry("FedaPay ledger lookup failed");

              if (!existingIncome) {
                const { error: incomeError } = await db.from("ledger_entries").insert({
                  tenant_id: order.tenant_id,
                  kind: "income",
                  amount: order.net_amount || order.total,
                  currency: "XOF",
                  method: "mobile_money",
                  reference: incomeRef,
                  label: `Encaissement commande #${order.number} (net commission)`,
                  reconciled: true,
                  occurred_at: new Date().toISOString(),
                });
                if (incomeError) return retry("FedaPay income ledger write failed");
              }

              if (Number(order.commission_amount) > 0) {
                const feeRef = `${eventId}_fee`;
                const { data: existingFee, error: feeLookupError } = await db
                  .from("ledger_entries")
                  .select("id")
                  .eq("reference", feeRef)
                  .maybeSingle();
                if (feeLookupError) return retry("FedaPay fee lookup failed");

                if (!existingFee) {
                  const { error: feeError } = await db.from("ledger_entries").insert({
                    tenant_id: order.tenant_id,
                    kind: "fee",
                    amount: order.commission_amount,
                    currency: "XOF",
                    method: "mobile_money",
                    reference: feeRef,
                    label: `Commission ElooGo commande #${order.number} (${order.commission_rate}%)`,
                    reconciled: true,
                    occurred_at: new Date().toISOString(),
                  });
                  if (feeError) return retry("FedaPay fee ledger write failed");
                }
              }
            }
          }
          // CAS 2 : Achat de domaine. Le montant est vérifié avant tout enregistrement.
          else if (meta.type === "domain" && meta.domain_id) {
            const eventId = "fedapay_" + ev.entity.id;
            const { error: eventError } = await db.from("payment_events").insert({
              id: eventId,
              type: "fedapay.transaction.approved.domain",
              payload: ev as never,
            });
            if (eventError) {
              if (eventError.code === "23505") return new Response("ok");
              console.error("FedaPay domain event persistence failed:", eventError);
              return new Response("retry", { status: 500 });
            }
            const { data: domain, error: domainError } = await db.from("domains")
              .select("id, tenant_id, price, status")
              .eq("id", meta.domain_id)
              .maybeSingle();
            if (domainError || !domain) {
              await db.from("payment_events").delete().eq("id", eventId);
              return new Response("retry", { status: 500 });
            }
            const registrar = await import("@/lib/registrar.server");
            const expectedXof = registrar.toXof(Number(domain.price ?? meta.price_usd ?? 0));
            if ((meta.tenant_id && meta.tenant_id !== domain.tenant_id) || domain.status !== "awaiting_payment"
              || !Number.isFinite(Number(ev.entity.amount)) || Math.abs(Number(ev.entity.amount) - expectedXof) > 0) {
              console.error("FedaPay domain payment mismatch or invalid state:", { domainId: domain.id, expectedXof, receivedXof: ev.entity.amount, status: domain.status });
              await db.from("domains").update({ status: "failed_refund", payment_ref: eventId }).eq("id", domain.id).eq("status", "awaiting_payment");
              return new Response("ok");
            }
            const fulfilled = await registrar.fulfillDomainOrder({
              domainId: domain.id,
              paymentRef: eventId,
              paidUsd: Number(domain.price),
              years: Number(meta.years) || 1,
            });
            if (!fulfilled) {
              console.error("FedaPay domain payment confirmed but fulfillment failed; manual refund/review required:", domain.id);
            }
          }
          // CAS 3 : C'est un abonnement SaaS ElooGo
          else if (meta.ref) {
            await activatePaidPeriod({
              eventId: `fedapay_${ev.entity.id}`,
              provider: "fedapay",
              ref: meta.ref,
              amount: ev.entity.amount,
              currency: "XOF",
              payload: ev,
              priceUsd: meta.price_usd ?? null,
            });
          }
        }

        return new Response("ok");
      },
    },
  },
});

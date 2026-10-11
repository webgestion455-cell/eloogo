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
            };
          };
        };

        if (ev.name === "transaction.approved") {
          const meta = ev.entity.custom_metadata ?? {};

          // CAS 1 : C'est le paiement d'une commande client !
          if (meta.type === "order" && meta.order_id) {
            const { data: order } = await db
              .from("orders")
              .select("id, number, tenant_id, total, commission_amount, net_amount, commission_rate, payment_mode")
              .eq("id", meta.order_id)
              .maybeSingle();

            if (order) {
              // 1. Marquer la commande comme payée
              await db
                .from("orders")
                .update({
                  payment_status: "paid",
                  payment_reference: `fedapay_${ev.entity.id}`,
                  updated_at: new Date().toISOString(),
                })
                .eq("id", order.id);

              // 2. Si encaissement par ElooGo (mode platform) -> Crédit automatique dans le portefeuille de l'entreprise
              if (order.payment_mode === "platform") {
                await db.from("ledger_entries").insert({
                  tenant_id: order.tenant_id,
                  kind: "income",
                  amount: order.net_amount || order.total,
                  currency: "XOF",
                  method: "mobile_money",
                  reference: `fedapay_${ev.entity.id}`,
                  label: `Encaissement commande #${order.number} (net commission)`,
                  reconciled: true,
                  occurred_at: new Date().toISOString(),
                });

                if (Number(order.commission_amount) > 0) {
                  await db.from("ledger_entries").insert({
                    tenant_id: order.tenant_id,
                    kind: "fee",
                    amount: order.commission_amount,
                    currency: "XOF",
                    method: "mobile_money",
                    reference: `fedapay_${ev.entity.id}_fee`,
                    label: `Commission ElooGo commande #${order.number} (${order.commission_rate}%)`,
                    reconciled: true,
                    occurred_at: new Date().toISOString(),
                  });
                }
              }
            }
          }
          // CAS 2 : C'est un abonnement SaaS ElooGo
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

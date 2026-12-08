import { createFileRoute } from "@tanstack/react-router";
import { activatePaidPeriod } from "@/lib/activate-plan.server";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

export async function valid(body: string, header: string, secret: string) {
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
              marketplace_order_id?: string;
              buyer_user_id?: string;
              guest_token_hash?: string;
              mp_order_id?: string;
              mp_payment_attempt_id?: string;
              guest_access_token_hash?: string;
              request_id?: string;
              user_id?: string;
              amount_usd?: number;
              amount_xof?: number;
              exchange_rate?: number;
              amount?: number;
              currency?: string;
            };
          };
        };

        if (ev.name === "transaction.approved") {
          const meta = ev.entity.custom_metadata ?? {};

          if (meta.type === "investrade_deposit" && meta.request_id) {
            const requestId = String(meta.request_id);
            if (!/^[0-9a-f-]{36}$/i.test(requestId) || !/^\\d{1,20}$/.test(String(ev.entity.id))) {
              return new Response("invalid InvesTrade payment metadata", { status: 400 });
            }
            const paidAmount = Number(ev.entity.amount);
            const currency = String(meta.currency ?? "").toUpperCase();
            if (!Number.isSafeInteger(paidAmount) || currency !== "XOF" || paidAmount <= 0) {
              return new Response("invalid InvesTrade paid amount", { status: 400 });
            }
            const { error } = await db.rpc("investrade_confirm_provider_deposit", {
              p_request_id: requestId,
              p_provider: "fedapay",
              p_provider_reference: String(ev.entity.id),
              p_paid_amount: paidAmount,
              p_currency: currency,
            });
            if (error) {
              console.error("InvesTrade FedaPay deposit settlement failed:", error.message);
              return new Response("retry", { status: 500 });
            }
            return new Response("ok");
          }

          if (meta.type === "live_chat_messages" && meta.purchase_id && meta.tenant_id) {
            const purchaseId = String(meta.purchase_id);
            const tenantId = String(meta.tenant_id);
            const amount = Number(ev.entity.amount);
            const quantity = Number(meta.quantity);
            if (!/^[0-9a-f-]{36}$/i.test(purchaseId) || !/^[0-9a-f-]{36}$/i.test(tenantId)
              || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000000
              || !Number.isSafeInteger(amount) || amount !== quantity * 25
              || String(meta.currency ?? "").toUpperCase() !== "XOF") {
              return new Response("invalid live message purchase", { status: 400 });
            }
            const { data: purchase, error: purchaseError } = await db.from("tenant_live_message_purchases")
              .select("id,tenant_id,message_quantity,total_fcfa,status")
              .eq("id", purchaseId).maybeSingle();
            if (purchaseError || !purchase || purchase.tenant_id !== tenantId
              || Number(purchase.message_quantity) !== quantity || Number(purchase.total_fcfa) !== amount) {
              console.error("FedaPay live message purchase mismatch", { purchaseId, tenantId });
              return new Response("live message purchase mismatch", { status: 400 });
            }
            const { error: creditError } = await db.rpc("confirm_live_message_purchase", {
              p_purchase_id: purchaseId, p_provider_reference: `fedapay_${ev.entity.id}`, p_paid_amount: amount,
            });
            if (creditError) {
              console.error("FedaPay live message credit failed", creditError.message);
              return new Response("retry", { status: 500 });
            }
            return new Response("ok");
          }

          // New independent Marketplace v2: settle only the mp_* order model.
          if (meta.type === "mp_marketplace_order" && meta.mp_order_id && meta.mp_payment_attempt_id) {
            const orderId = String(meta.mp_order_id);
            const attemptId = String(meta.mp_payment_attempt_id);
            const buyerId = String(meta.buyer_user_id ?? "");
            const guestHash = String(meta.guest_token_hash ?? "");
            const authenticatedBuyer = /^[0-9a-f-]{36}$/i.test(buyerId);
            const guestBuyer = /^[a-f0-9]{64}$/i.test(guestHash);
            if (!/^[0-9a-f-]{36}$/i.test(orderId) || !/^[0-9a-f-]{36}$/i.test(attemptId) || (!authenticatedBuyer && !guestBuyer)) {
              return new Response("invalid Marketplace v2 metadata", { status: 400 });
            }
            const { data: order, error: orderError } = await db.from("mp_orders")
              .select("id,buyer_user_id,guest_access_token_hash,grand_total_minor,currency,status")
              .eq("id", orderId).maybeSingle();
            if (orderError || !order) return new Response("Marketplace v2 order not found", { status: 404 });
            const identityMatches = authenticatedBuyer
              ? order.buyer_user_id === buyerId
              : order.buyer_user_id === null && order.guest_access_token_hash === guestHash;
            const amount = Number(ev.entity.amount);
            const currency = String(meta.currency ?? "").toUpperCase();
            if (!identityMatches || order.currency !== "XOF" || currency !== "XOF"
              || !Number.isSafeInteger(amount) || amount !== Number(order.grand_total_minor)
              || order.status === "cancelled" || order.status === "refunded") {
              console.error("Marketplace v2 FedaPay amount or buyer mismatch", { orderId, currency, amount });
              return new Response("Marketplace v2 payment mismatch", { status: 400 });
            }
            const { data: attempt, error: attemptError } = await db.from("mp_payment_attempts")
              .select("id,provider,provider_reference,amount_minor,currency,status")
              .eq("id", attemptId).eq("order_id", orderId).maybeSingle();
            if (attemptError || !attempt || attempt.provider !== "fedapay"
              || attempt.provider_reference !== String(ev.entity.id)
              || Number(attempt.amount_minor) !== amount || attempt.currency !== "XOF") {
              return new Response("Marketplace v2 payment attempt mismatch", { status: 400 });
            }
            const eventId = `fedapay_${ev.entity.id}`;
            const { error: eventError } = await db.from("payment_events").insert({
              id: eventId, type: "fedapay.transaction.approved.marketplace_v2", payload: ev as never,
            });
            if (eventError && eventError.code !== "23505") {
              console.error("Marketplace v2 event persistence failed", eventError.message);
              return new Response("retry", { status: 500 });
            }
            const { error: settleError } = await db.rpc("mp_finalize_fedapay_payment", {
              p_order_id: orderId, p_payment_attempt_id: attemptId,
              p_provider_reference: String(ev.entity.id), p_amount_minor: amount,
              p_currency: "XOF", p_event_id: eventId,
            });
            if (settleError) {
              if (!eventError) await db.from("payment_events").delete().eq("id", eventId);
              console.error("Marketplace v2 settlement failed", settleError.message);
              return new Response("retry", { status: 500 });
            }
            return new Response("ok");
          }

          // Marketplace: only a signed FedaPay approval matching the stored order can mark it paid.
          if (meta.type === "marketplace_order" && meta.marketplace_order_id) {
            const orderId = String(meta.marketplace_order_id);
            const buyerId = String(meta.buyer_user_id ?? "");
            const guestHash = String(meta.guest_token_hash ?? "");
            const isAuthenticatedBuyer = /^[0-9a-f-]{36}$/i.test(buyerId);
            const isGuestBuyer = /^[a-f0-9]{32}$/i.test(guestHash);
            if (!/^[0-9a-f-]{36}$/i.test(orderId) || (!isAuthenticatedBuyer && !isGuestBuyer)) return new Response("invalid marketplace metadata", { status: 400 });
            const eventId = `fedapay_${ev.entity.id}`;
            const { error: eventError } = await db.from("payment_events").insert({ id: eventId, type: "fedapay.transaction.approved.marketplace", payload: ev as never });
            if (eventError) { if (eventError.code === "23505") return new Response("ok"); console.error("Marketplace FedaPay event persistence failed", eventError.message); return new Response("retry", { status: 500 }); }
            const { data: order, error: orderError } = await db.from("marketplace_orders").select("id,buyer_user_id,guest_token_hash,total,currency,payment_method,payment_status,status").eq("id", orderId).maybeSingle();
            if (orderError || !order) { await db.from("payment_events").delete().eq("id", eventId); return new Response("marketplace order not found", { status: 404 }); }
            const amount = Number(ev.entity.amount);
            const currency = String(meta.currency ?? "XOF").toUpperCase();
            const identityMatches = isAuthenticatedBuyer
              ? order.buyer_user_id === buyerId
              : order.buyer_user_id === null && order.guest_token_hash === guestHash;
            if (!identityMatches || order.payment_method !== "fedapay" || order.status === "cancelled" || order.currency !== "XOF" || currency !== "XOF" || !Number.isSafeInteger(amount) || amount !== Math.round(Number(order.total))) {
              console.error("Marketplace FedaPay payment mismatch", { orderId, currency, amount }); await db.from("payment_events").delete().eq("id", eventId); return new Response("marketplace payment mismatch", { status: 400 });
            }
            if (order.payment_status !== "paid") {
              let updateQuery: any = db.from("marketplace_orders").update({ payment_status: "paid", payment_reference: eventId, updated_at: new Date().toISOString() }).eq("id", orderId).eq("payment_method", "fedapay").in("payment_status", ["pending", "failed"]);
              updateQuery = isAuthenticatedBuyer ? updateQuery.eq("buyer_user_id", buyerId) : updateQuery.is("buyer_user_id", null).eq("guest_token_hash", guestHash);
              const { data: updated, error: updateError } = await updateQuery.select("id").maybeSingle();
              if (updateError || !updated) { await db.from("payment_events").delete().eq("id", eventId); console.error("Marketplace FedaPay paid-state update failed", updateError?.message ?? "no row updated"); return new Response("retry", { status: 500 }); }
            }
            return new Response("ok");
          }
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
              .select("id, number, tenant_id, total, commission_amount, net_amount, commission_rate, payment_mode, payment_method, payment_status")
              .eq("id", meta.order_id)
              .maybeSingle();
            if (orderError || !order) return retry("FedaPay order lookup failed");
            if (meta.tenant_id && meta.tenant_id !== order.tenant_id) return retry("FedaPay order tenant mismatch");
            const { data: orderTenant, error: tenantError } = await db.from("tenants")
              .select("currency,name")
              .eq("id", order.tenant_id)
              .maybeSingle();
            if (tenantError || !orderTenant) return retry("FedaPay order currency lookup failed");
            const expectedCurrency = String(orderTenant.currency ?? "XOF").toUpperCase();
            const actualAmount = Number(ev.entity.amount);
            if (expectedCurrency !== "XOF" || !Number.isFinite(actualAmount) || Math.round(actualAmount) !== Math.round(Number(order.total))) {
              console.error("FedaPay order amount/currency mismatch:", { orderId: order.id, expectedCurrency, actualAmount, expectedAmount: order.total });
              await db.rpc("notify_platform_admins", {
                p_event_key: "platform.payment.order_amount_mismatch",
                p_title: "Paiement Mobile Money à vérifier",
                p_body: `Commande #${order.number} chez ${String(orderTenant.name ?? "établissement").slice(0, 100)} : montant ou devise FedaPay inattendu.`,
              });
              return new Response("payment amount mismatch");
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
                  amount: order.net_amount ?? order.total,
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
          // CAS 2 : achat d'un domaine. La référence est créée côté serveur et le webhook signé
          // constitue la seule preuve autorisant l'enregistrement chez le registrar.
          else if (meta.ref?.startsWith("dom:")) {
            const [, domainId, yearsText] = meta.ref.split(":");
            const years = Number(yearsText);
            if (!/^[0-9a-f-]{36}$/i.test(domainId ?? "") || !Number.isInteger(years) || years < 1 || years > 5) {
              return new Response("invalid domain reference", { status: 400 });
            }
            const { fulfillDomainOrder } = await import("@/lib/registrar.server");
            const ok = await fulfillDomainOrder({
              domainId,
              paymentRef: `fedapay_${ev.entity.id}`,
              paidAmount: Number(ev.entity.amount),
              currency: "XOF",
              years,
            });
            if (!ok) console.error("FedaPay domain fulfillment could not be confirmed:", domainId);
          }
          // CAS 3 : abonnement SaaS ElooGo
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
        } else if (
          ["transaction.canceled", "transaction.cancelled", "transaction.declined", "transaction.failed"].includes(ev.name) &&
          ((ev.entity.custom_metadata?.type === "order" && ev.entity.custom_metadata.order_id) || (ev.entity.custom_metadata?.type === "marketplace_order" && ev.entity.custom_metadata.marketplace_order_id) || (ev.entity.custom_metadata?.type === "mp_marketplace_order" && ev.entity.custom_metadata.mp_order_id && ev.entity.custom_metadata.mp_payment_attempt_id))
        ) {
          // Échec de tentative uniquement : la commande reste visible et payable par une nouvelle tentative.
          const meta = ev.entity.custom_metadata!;
          const reference = `fedapay_${ev.entity.id}`;
          let failureUpdate: any;
          if (meta.type === "mp_marketplace_order") {
            const { error: cancelError } = await db.rpc("mp_cancel_pending_order", {
              p_order_id: meta.mp_order_id!, p_payment_attempt_id: meta.mp_payment_attempt_id!,
              p_provider_reference: String(ev.entity.id), p_reason: ev.name,
            });
            if (cancelError) { console.error("Marketplace v2 cancellation failed:", cancelError.message); return new Response("retry", { status: 500 }); }
          } else if (meta.type === "marketplace_order") {
            let query: any = db.from("marketplace_orders").update({ payment_status: "failed", updated_at: new Date().toISOString() })
              .eq("id", meta.marketplace_order_id!).eq("payment_reference", reference).neq("payment_status", "paid").neq("status", "cancelled");
            if (meta.buyer_user_id) query = query.eq("buyer_user_id", meta.buyer_user_id);
            else if (meta.guest_token_hash) query = query.is("buyer_user_id", null).eq("guest_token_hash", meta.guest_token_hash);
            else return new Response("invalid marketplace failure metadata", { status: 400 });
            failureUpdate = await query;
          } else {
            failureUpdate = await db.from("orders").update({ payment_status: "failed", updated_at: new Date().toISOString() })
              .eq("id", meta.order_id!).eq("payment_reference", reference).neq("payment_status", "paid").neq("status", "cancelled");
          }
          if (failureUpdate.error) { console.error("FedaPay order failure update failed:", failureUpdate.error); return new Response("retry", { status: 500 }); }
        }

        return new Response("ok");
      },
    },
  },
});

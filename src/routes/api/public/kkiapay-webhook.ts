import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { verifyKkiapayWebhookSecret, verifyKkiapayTransaction } from "@/lib/kkiapay.server";

/**
 * KKiaPay notifies this endpoint after a transaction event.
 * The callback payload is never treated as proof of payment: the transaction is
 * re-read with the private server credentials before any order is fulfilled.
 */
export const Route = createFileRoute("/api/public/kkiapay-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const expectedSecret = process.env["KKIAPAY_WEBHOOK_SECRET"] ?? "";
        if (!verifyKkiapayWebhookSecret(request.headers.get("x-kkiapay-secret"), expectedSecret)) {
          return new Response("unauthorized", { status: 401 });
        }

        let payload: Record<string, unknown>;
        try {
          const value: unknown = await request.json();
          if (!value || typeof value !== "object" || Array.isArray(value)) return new Response("invalid payload", { status: 400 });
          payload = value as Record<string, unknown>;
        } catch {
          return new Response("invalid payload", { status: 400 });
        }

        const transactionId = String(payload.transactionId ?? payload.transaction_id ?? "").trim();
        const partnerId = String(payload.partnerId ?? payload.partner_id ?? "").trim();
        const eventType = String(payload.event ?? "").toLowerCase();
        if (!/^[A-Za-z0-9_-]{4,120}$/.test(transactionId)) return new Response("invalid transaction reference", { status: 400 });
        if (!/^[0-9a-f-]{36}$/i.test(partnerId)) return new Response("missing order reference", { status: 400 });

        // Failure notifications can only mark an existing, still-unpaid attempt as failed.
        if (eventType === "transaction.failed") {
          const { error } = await db.from("orders").update({
            payment_status: "failed", updated_at: new Date().toISOString(),
          }).eq("id", partnerId).eq("payment_method", "mobile_money").neq("payment_status", "paid").neq("status", "cancelled");
          if (error) return new Response("retry", { status: 500 });
          return new Response("ok");
        }
        if (eventType !== "transaction.success") return new Response("ignored", { status: 200 });

        let verified;
        try {
          verified = await verifyKkiapayTransaction(transactionId);
        } catch (error) {
          console.error("KKiaPay webhook verification unavailable", error instanceof Error ? error.name : "unknown");
          return new Response("verification unavailable", { status: 503 });
        }

        const verifiedStatus = String(verified.status ?? "").trim().toLowerCase();
        const success = verifiedStatus === "success" || verifiedStatus === "successful" || verified.isPaymentSucces === true;
        if (!success) return new Response("transaction not confirmed", { status: 202 });
        const verifiedId = String(verified.transactionId ?? "").trim();
        if (verifiedId && verifiedId !== transactionId) return new Response("transaction reference mismatch", { status: 409 });

        const { data: order, error: orderError } = await db.from("orders")
          .select("id,number,tenant_id,total,commission_amount,net_amount,commission_rate,payment_mode,payment_method,payment_status")
          .eq("id", partnerId).maybeSingle();
        if (orderError) return new Response("order lookup failed", { status: 500 });
        if (!order) return new Response("unknown order", { status: 404 });
        if (order.payment_status === "paid") return new Response("ok");
        if (order.payment_method !== "mobile_money") return new Response("wrong payment method", { status: 409 });

        const { data: tenant, error: tenantError } = await db.from("tenants")
          .select("currency,name").eq("id", order.tenant_id).maybeSingle();
        if (tenantError || !tenant) return new Response("tenant lookup failed", { status: 500 });
        const currency = String(verified.currency ?? "XOF").toUpperCase();
        const expectedCurrency = String(tenant.currency ?? "XOF").toUpperCase();
        const amount = Number(verified.amount);
        if (currency !== expectedCurrency || !Number.isFinite(amount) || Math.abs(amount - Number(order.total)) > 0.000001) {
          await db.rpc("notify_platform_admins", {
            p_event_key: "platform.payment.kkiapay_order_amount_mismatch",
            p_title: "Paiement KKiaPay à vérifier",
            p_body: `Commande #${order.number} chez ${String(tenant.name ?? "établissement").slice(0, 100)} : montant ou devise KKiaPay inattendu.`,
          });
          return new Response("payment amount mismatch", { status: 409 });
        }

        const eventId = `kkiapay_${transactionId}`;
        const { error: eventError } = await db.from("payment_events").insert({
          id: eventId, type: "kkiapay.transaction.successful.order",
          payload: { transactionId, partnerId, event: eventType, verifiedStatus } as never,
        });
        if (eventError) {
          if (eventError.code === "23505") return new Response("ok");
          return new Response("event persistence failed", { status: 500 });
        }

        const { error: updateError } = await db.from("orders").update({
          payment_status: "paid", payment_reference: transactionId, updated_at: new Date().toISOString(),
        }).eq("id", order.id).eq("payment_status", "unpaid").neq("status", "cancelled");
        if (updateError) {
          await db.from("payment_events").delete().eq("id", eventId);
          return new Response("order update failed", { status: 500 });
        }

        if (order.payment_mode === "platform") {
          const { data: income, error: incomeLookupError } = await db.from("ledger_entries")
            .select("id").eq("reference", eventId).maybeSingle();
          if (incomeLookupError) return new Response("ledger lookup failed", { status: 500 });
          if (!income) {
            const { error } = await db.from("ledger_entries").insert({
              tenant_id: order.tenant_id, kind: "income", amount: order.net_amount ?? order.total,
              currency: expectedCurrency, method: "mobile_money", reference: eventId,
              label: `Encaissement KKiaPay commande #${order.number} (net commission)`,
              reconciled: true, occurred_at: new Date().toISOString(),
            });
            if (error) return new Response("income ledger failed", { status: 500 });
          }
          if (Number(order.commission_amount) > 0) {
            const feeRef = `${eventId}_fee`;
            const { data: fee, error: feeLookupError } = await db.from("ledger_entries")
              .select("id").eq("reference", feeRef).maybeSingle();
            if (feeLookupError) return new Response("fee lookup failed", { status: 500 });
            if (!fee) {
              const { error } = await db.from("ledger_entries").insert({
                tenant_id: order.tenant_id, kind: "fee", amount: order.commission_amount,
                currency: expectedCurrency, method: "mobile_money", reference: feeRef,
                label: `Commission ElooGo commande #${order.number} (${order.commission_rate}%)`,
                reconciled: true, occurred_at: new Date().toISOString(),
              });
              if (error) return new Response("fee ledger failed", { status: 500 });
            }
          }
        }
        return new Response("ok");
      },
    },
  },
});

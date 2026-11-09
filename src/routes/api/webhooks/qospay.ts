import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { getQosPayRequestedAmount, getQosPayTransactionStatus, normalizeQosPayTransactionStatus } from "@/lib/qospay.server";
import { activatePaidPeriod } from "@/lib/activate-plan.server";

function findTransRef(value: unknown, depth = 0): string | null {
  if (depth > 5 || !value || typeof value !== "object") return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findTransRef(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  const record = value as Record<string, unknown>;
  for (const key of ["transRef", "transactionReference", "transaction_reference", "reference"]) {
    const candidate = record[key];
    if (typeof candidate === "string" && /^(?:ELOOGO_[A-Za-z0-9_-]{8,80}|ELG[0-9A-F]{15})$/i.test(candidate)) return candidate;
  }
  for (const child of Object.values(record)) {
    const found = findTransRef(child, depth + 1);
    if (found) return found;
  }
  return null;
}

function normalizeTenantUuid(value: string): string {
  if (value.length === 36) return value;
  if (!/^[0-9a-f]{32}$/i.test(value)) return value;
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
}

export const Route = createFileRoute("/api/webhooks/qospay")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const transRef = url.searchParams.get("transRef") ?? url.searchParams.get("transref");
        if (!transRef || !/^(?:ELOOGO_[A-Za-z0-9_-]{8,80}|ELG[0-9A-F]{15})$/i.test(transRef)) return new Response("missing transaction reference", { status: 400 });
        // QOSPAY hosted Checkout returns the browser here. Reuse the same
        // server-side status reconciliation as the authenticated webhook;
        // never trust the status query parameter sent by the browser.
        const checked = await fetch(request.url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transRef }),
        });
        const destination = checked.ok || checked.status === 202 || checked.status === 503
          ? `/paiement/attente?provider=qospay&reference=${encodeURIComponent(transRef)}`
          : `/paiement/annule?provider=qospay&reference=${encodeURIComponent(transRef)}`;
        return Response.redirect(new URL(destination, url.origin), 303);
      },
      POST: async ({ request }) => {
        const url = new URL(request.url);
        let payload: unknown = null;
        const rawBody = await request.text();
        try { payload = rawBody ? JSON.parse(rawBody) : null; }
        catch {
          const form = new URLSearchParams(rawBody);
          payload = Object.fromEntries(form.entries());
        }
        const transRef = findTransRef(payload) ?? url.searchParams.get("transRef");
        if (!transRef || !/^(?:ELOOGO_[A-Za-z0-9_-]{8,80}|ELG[0-9A-F]{15})$/i.test(transRef)) {
          return new Response("missing transaction reference", { status: 400 });
        }

        // Reject random references before spending a provider status API call.
        // The callback itself is not a proof of payment; only pre-existing ElooGo intents qualify.
        if (/^ELG[0-9A-F]{15}$/i.test(transRef)) {
          const [subscriptionLookup, domainLookup, liveLookup, orderLookup] = await Promise.all([
            db.from("payment_events").select("id").eq("id", "qospay_plan_intent_" + transRef)
              .eq("type", "qospay.subscription.intent").maybeSingle(),
            db.from("payment_events").select("id").eq("id", "qospay_domain_intent_" + transRef)
              .eq("type", "qospay.domain.intent").maybeSingle(),
            db.from("tenant_live_message_purchases").select("id").eq("provider_reference", transRef).maybeSingle(),
            db.from("orders").select("id").eq("payment_reference", transRef).maybeSingle(),
          ]);
          if (subscriptionLookup.error || domainLookup.error || liveLookup.error || orderLookup.error) return new Response("reference lookup failed", { status: 500 });
          if (!subscriptionLookup.data && !domainLookup.data && !liveLookup.data && !orderLookup.data) return new Response("unknown reference", { status: 404 });
        }

        // The callback body is only a notification. The authenticated QOSPAY status
        // endpoint is the sole source of truth for payment finality.
        let status;
        try {
          status = await getQosPayTransactionStatus(transRef);
        } catch (error) {
          console.error("QOSPAY callback status lookup failed:", error instanceof Error ? error.name : "unknown");
          return new Response("status lookup unavailable", { status: 503 });
        }
        const normalized = normalizeQosPayTransactionStatus(status);
        if (status.transRef && String(status.transRef) !== transRef) {
          console.error("QOSPAY transaction reference mismatch", { requested: transRef, returned: String(status.transRef).slice(0, 80) });
          return new Response("transaction reference mismatch", { status: 409 });
        }
        const tracePayload = {
          transRef,
          status: normalized || "UNKNOWN",
          responseCode: String(status.responseCode ?? "").slice(0, 20),
          providerReference: status.providerReference ? String(status.providerReference).slice(0, 120) : null,
          requestedAmount: Number.isFinite(getQosPayRequestedAmount(status)) ? getQosPayRequestedAmount(status) : null,
          amountPaid: status.amountPaid == null ? null : Number(status.amountPaid),
          currencyCode: String(status.currencyCode ?? "").slice(0, 8),
          checkedAt: new Date().toISOString(),
        };
        const { error: traceError } = await db.from("payment_events").upsert({
          id: `qospay_status_${transRef}`,
          type: "qospay.transaction.status",
          payload: tracePayload as never,
        }, { onConflict: "id" });
        if (traceError) {
          console.error("QOSPAY transaction trace persistence failed", { transRef, code: traceError.code });
          return new Response("trace persistence failed", { status: 503 });
        }
        console.info("QOSPAY transaction status reconciled", tracePayload);

        // Current Merchant API subscription references are compact ELG... IDs.
        // Reconcile their persisted intent here as well as through the signed-in polling action.
        const { data: subscriptionIntent, error: subscriptionIntentError } = await db.from("payment_events")
          .select("payload").eq("id", "qospay_plan_intent_" + transRef)
          .eq("type", "qospay.subscription.intent").maybeSingle();
        if (subscriptionIntentError) return new Response("subscription intent lookup failed", { status: 500 });
        if (subscriptionIntent?.payload) {
          const intent = subscriptionIntent.payload as Record<string, unknown>;
          if (normalized === "PENDING") return new Response("pending", { status: 202 });
          if (normalized === "REVIEW_REQUIRED") {
            const reviewPayload = { ...intent, status: "review_required", lastCheckedAt: new Date().toISOString() };
            await db.from("payment_events").update({ payload: reviewPayload as never })
              .eq("id", "qospay_plan_intent_" + transRef);
            if (typeof intent.idempotencyKey === "string") {
              await db.from("payment_events").update({ payload: reviewPayload as never })
                .eq("id", "qospay_plan_request_" + intent.idempotencyKey);
            }
            return new Response("review required", { status: 202 });
          }
          if (normalized === "FAILED") {
            const failedPayload = { ...intent, status: "failed", lastCheckedAt: new Date().toISOString() };
            await db.from("payment_events").update({ payload: failedPayload as never })
              .eq("id", "qospay_plan_intent_" + transRef);
            if (typeof intent.idempotencyKey === "string") {
              await db.from("payment_events").update({ payload: failedPayload as never })
                .eq("id", "qospay_plan_request_" + intent.idempotencyKey);
            }
            return new Response("failed");
          }
          if (normalized !== "SUCCESSFUL") return new Response("review required", { status: 202 });
          if (status.transRef && String(status.transRef) !== transRef) return new Response("transaction reference mismatch", { status: 409 });
          const expectedAmount = Number(intent.amount);
          const actualAmount = getQosPayRequestedAmount(status);
          if (String(intent.currency ?? "").toUpperCase() !== "XOF"
            || String(status.currencyCode ?? "").toUpperCase() !== "XOF"
            || !Number.isSafeInteger(actualAmount) || actualAmount !== expectedAmount) {
            const reviewPayload = { ...intent, status: "review_required", mismatch: true, lastCheckedAt: new Date().toISOString() };
            await db.from("payment_events").update({ payload: reviewPayload as never })
              .eq("id", "qospay_plan_intent_" + transRef);
            if (typeof intent.idempotencyKey === "string") {
              await db.from("payment_events").update({ payload: reviewPayload as never })
                .eq("id", "qospay_plan_request_" + intent.idempotencyKey);
            }
            return new Response("payment amount mismatch", { status: 409 });
          }
          const tenantId = String(intent.tenantId ?? "");
          const plan = String(intent.plan ?? "");
          const cycle = String(intent.cycle ?? "");
          if (!/^[0-9a-f-]{36}$/i.test(tenantId) || !["pro", "business"].includes(plan) || !["monthly", "yearly"].includes(cycle)) {
            return new Response("invalid subscription intent", { status: 409 });
          }
          const activated = await activatePaidPeriod({
            eventId: "qospay_" + transRef, provider: "qospay",
            ref: tenantId + ":" + plan + ":" + cycle,
            amount: actualAmount, currency: "XOF",
            payload: { transRef, status: normalized, providerReference: status.providerReference ?? null },
          });
          if (!activated) return new Response("subscription activation failed", { status: 500 });
          const paidPayload = { ...intent, status: "paid", lastCheckedAt: new Date().toISOString() };
          await db.from("payment_events").update({ payload: paidPayload as never })
            .eq("id", "qospay_plan_intent_" + transRef);
          if (typeof intent.idempotencyKey === "string") {
            await db.from("payment_events").update({ payload: paidPayload as never })
              .eq("id", "qospay_plan_request_" + intent.idempotencyKey);
          }
          return new Response("ok");
        }

        const { data: domainIntent, error: domainIntentError } = await db.from("payment_events")
          .select("payload").eq("id", "qospay_domain_intent_" + transRef)
          .eq("type", "qospay.domain.intent").maybeSingle();
        if (domainIntentError) return new Response("domain intent lookup failed", { status: 500 });
        if (domainIntent?.payload) {
          const intent = domainIntent.payload as Record<string, unknown>;
          if (normalized === "PENDING") return new Response("pending", { status: 202 });
          if (normalized === "REVIEW_REQUIRED") {
            const reviewPayload = { ...intent, status: "review_required", lastCheckedAt: new Date().toISOString() };
            await db.from("payment_events").update({ payload: reviewPayload as never }).eq("id", "qospay_domain_intent_" + transRef);
            if (typeof intent.idempotencyKey === "string") await db.from("payment_events").update({ payload: reviewPayload as never }).eq("id", "qospay_domain_request_" + intent.idempotencyKey);
            return new Response("review required", { status: 202 });
          }
          if (normalized === "FAILED") {
            const failedPayload = { ...intent, status: "failed", lastCheckedAt: new Date().toISOString() };
            await db.from("payment_events").update({ payload: failedPayload as never }).eq("id", "qospay_domain_intent_" + transRef);
            if (typeof intent.idempotencyKey === "string") await db.from("payment_events").update({ payload: failedPayload as never }).eq("id", "qospay_domain_request_" + intent.idempotencyKey);
            return new Response("failed");
          }
          if (normalized !== "SUCCESSFUL") return new Response("review required", { status: 202 });
          if (status.transRef && String(status.transRef) !== transRef) return new Response("transaction reference mismatch", { status: 409 });
          const actualAmount = getQosPayRequestedAmount(status);
          if (String(intent.currency ?? "").toUpperCase() !== "XOF" || String(status.currencyCode ?? "").toUpperCase() !== "XOF"
            || !Number.isSafeInteger(actualAmount) || actualAmount !== Number(intent.amountXof)) {
            const reviewPayload = { ...intent, status: "review_required", mismatch: true, lastCheckedAt: new Date().toISOString() };
            await db.from("payment_events").update({ payload: reviewPayload as never }).eq("id", "qospay_domain_intent_" + transRef);
            if (typeof intent.idempotencyKey === "string") await db.from("payment_events").update({ payload: reviewPayload as never }).eq("id", "qospay_domain_request_" + intent.idempotencyKey);
            return new Response("domain payment amount mismatch", { status: 409 });
          }
          const domainId = String(intent.domainId ?? ""), years = Number(intent.years);
          if (!/^[0-9a-f-]{36}$/i.test(domainId) || !Number.isInteger(years) || years < 1 || years > 5) return new Response("invalid domain intent", { status: 409 });
          const activated = await activatePaidPeriod({ eventId: "qospay_" + transRef, provider: "qospay",
            ref: "dom:" + domainId + ":" + years, amount: actualAmount, currency: "XOF",
            payload: { transRef, status: normalized, providerReference: status.providerReference ?? null } });
          if (!activated) return new Response("domain fulfillment failed", { status: 500 });
          const paidPayload = { ...intent, status: "paid", lastCheckedAt: new Date().toISOString() };
          await db.from("payment_events").update({ payload: paidPayload as never }).eq("id", "qospay_domain_intent_" + transRef);
          if (typeof intent.idempotencyKey === "string") await db.from("payment_events").update({ payload: paidPayload as never }).eq("id", "qospay_domain_request_" + intent.idempotencyKey);
          return new Response("ok");
        }

        if (normalized === "PENDING") {
          return new Response("pending", { status: 202 });
        }
        // The Merchant API exposes requestedAmount (the merchant-submitted amount).
        // amountPaid can include downstream fee treatment and must not replace it.
        const requestedAmount = getQosPayRequestedAmount(status);
        const planMatch = /^ELOOGO_PLAN_([0-9a-f]{32}|[0-9a-f-]{36})_(pro|business)_(monthly|yearly)_([a-z0-9]{12,16})$/i.exec(transRef);
        if (planMatch) {
          if (normalized !== "SUCCESSFUL") return new Response(["FAILED", "CANCELLED", "CANCELED", "REVERSED"].includes(normalized) ? "failed" : "unrecognized status", { status: ["FAILED", "CANCELLED", "CANCELED", "REVERSED"].includes(normalized) ? 200 : 202 });
          const activated = await activatePaidPeriod({
            eventId: `qospay_${transRef}`,
            provider: "qospay",
            ref: `${normalizeTenantUuid(planMatch[1])}:${planMatch[2]}:${planMatch[3]}`,
            amount: requestedAmount,
            currency: String(status.currencyCode ?? ""),
            payload: { transRef, status: normalized, providerReference: status.providerReference ?? null },
          });
          return activated ? new Response("ok") : new Response("subscription activation failed", { status: 500 });
        }

        const domainMatch = /^ELOOGO_DOMAIN_([0-9a-f-]{36})_([1-5])_([a-z0-9]{16})$/i.exec(transRef);
        if (domainMatch) {
          if (normalized !== "SUCCESSFUL") return new Response(["FAILED", "CANCELLED", "CANCELED", "REVERSED", "INSUFFICIENT_FUNDS"].includes(normalized) ? "failed" : "unrecognized status", { status: ["FAILED", "CANCELLED", "CANCELED", "REVERSED", "INSUFFICIENT_FUNDS"].includes(normalized) ? 200 : 202 });
          const activated = await activatePaidPeriod({ eventId: `qospay_${transRef}`, provider: "qospay", ref: `dom:${domainMatch[1]}:${domainMatch[2]}`, amount: requestedAmount, currency: String(status.currencyCode ?? ""), payload: { transRef, status: normalized, providerReference: status.providerReference ?? null } });
          return activated ? new Response("ok") : new Response("domain fulfillment failed", { status: 500 });
        }

        const legacyLiveMatch = /^ELOOGO_LIVE_([0-9a-f-]{36})$/i.exec(transRef);
        const compactLiveMatch = /^ELG[0-9A-F]{15}$/i.test(transRef);
        if (legacyLiveMatch || compactLiveMatch) {
          const purchaseQuery = db.from("tenant_live_message_purchases").select("id,tenant_id,message_quantity,total_fcfa,status,provider,provider_reference");
          const { data: purchase, error: purchaseError } = legacyLiveMatch
            ? await purchaseQuery.eq("id", legacyLiveMatch[1]).maybeSingle()
            : await purchaseQuery.eq("provider_reference", transRef).maybeSingle();
          if (purchaseError || !purchase) return new Response("Live purchase not found", { status: 404 });
          if (purchase.provider !== "qospay" || (compactLiveMatch && purchase.provider_reference !== transRef)) return new Response("Live provider reference mismatch", { status: 409 });
          const { data: liveIntent } = compactLiveMatch
            ? await db.from("payment_events").select("payload").eq("id", "qospay_live_intent_" + transRef).eq("type", "qospay.live.intent").maybeSingle()
            : { data: null };
          const intentPayload = liveIntent?.payload as Record<string, unknown> | undefined;
          const persistLiveState = async (state: string, extra: Record<string, unknown> = {}) => {
            if (!intentPayload) return;
            const next = { ...intentPayload, ...extra, status: state, lastCheckedAt: new Date().toISOString() };
            await db.from("payment_events").update({ payload: next as never }).eq("id", "qospay_live_intent_" + transRef);
            if (typeof intentPayload.idempotencyKey === "string") {
              await db.from("payment_events").update({ payload: next as never }).eq("id", "qospay_live_request_" + intentPayload.idempotencyKey);
            }
          };
          if (normalized !== "SUCCESSFUL") {
            if (normalized === "FAILED") {
              const { error } = await db.from("tenant_live_message_purchases").update({ status: "failed" }).eq("id", purchase.id).eq("status", "pending");
              if (error) return new Response("retry", { status: 500 });
              await persistLiveState("failed");
              return new Response("failed");
            }
            await persistLiveState("review_required");
            return new Response("unrecognized status", { status: 202 });
          }
          if (purchase.status === "paid") { await persistLiveState("paid"); return new Response("ok"); }
          const amount = requestedAmount;
          if (String(status.currencyCode ?? "").toUpperCase() !== "XOF" || !Number.isSafeInteger(amount) || amount !== Number(purchase.total_fcfa)) {
            await persistLiveState("review_required", { mismatch: true });
            return new Response("Live purchase amount mismatch", { status: 409 });
          }
          const { error } = await db.rpc("confirm_live_message_purchase", { p_purchase_id: purchase.id, p_provider_reference: `qospay_${transRef}`, p_paid_amount: amount });
          if (error) { console.error("QOSPAY Live credit confirmation failed:", error.message); await persistLiveState("review_required"); return new Response("retry", { status: 500 }); }
          await persistLiveState("paid");
          return new Response("ok");
        }

        const { data: order, error: orderError } = await db.from("orders")
          .select("id,number,tenant_id,total,commission_amount,net_amount,commission_rate,payment_mode,payment_status")
          .eq("payment_reference", transRef)
          .maybeSingle();
        if (orderError) {
          console.error("QOSPAY order lookup failed:", orderError.message);
          return new Response("retry", { status: 500 });
        }
        if (!order) return new Response("unknown reference", { status: 404 });
        if (order.payment_status === "paid" && normalized !== "SUCCESSFUL") return new Response("ok");
        if (normalized === "PENDING" || normalized === "PROCESSING" || normalized === "INITIATED" || !normalized) {
          return new Response("pending", { status: 202 });
        }
        if (normalized !== "SUCCESSFUL") {
          if (["FAILED", "CANCELLED", "CANCELED", "REVERSED", "INSUFFICIENT_FUNDS"].includes(normalized)) {
            const { error } = await db.from("orders").update({ payment_status: "failed", updated_at: new Date().toISOString() })
              .eq("id", order.id).eq("payment_reference", transRef).neq("payment_status", "paid");
            if (error) return new Response("retry", { status: 500 });
            return new Response("failed");
          }
          // Unknown provider statuses (including reversal-review states) are never mapped to success or failure.
          return new Response("unrecognized status", { status: 202 });
        }

        const { data: tenant, error: tenantError } = await db.from("tenants")
          .select("currency,name").eq("id", order.tenant_id).maybeSingle();
        if (tenantError || !tenant) return new Response("tenant lookup failed", { status: 500 });
        const expectedCurrency = String(tenant.currency ?? "XOF").toUpperCase();
        const actualCurrency = String(status.currencyCode ?? "").toUpperCase();
        const actualAmount = requestedAmount;
        if (actualCurrency !== expectedCurrency || !Number.isFinite(actualAmount)
          || Math.abs(actualAmount - Number(order.total)) > 0.000001) {
          console.error("QOSPAY order amount/currency mismatch", { transRef, expectedCurrency, actualCurrency, expectedAmount: order.total, actualAmount });
          await db.rpc("notify_platform_admins", {
            p_event_key: "platform.payment.qospay_order_amount_mismatch",
            p_title: "Paiement QOSPAY à vérifier",
            p_body: `Commande #${order.number} chez ${String(tenant.name ?? "établissement").slice(0, 100)} : montant ou devise QOSPAY inattendu.`,
          });
          return new Response("payment amount mismatch", { status: 409 });
        }

        const eventId = `qospay_${transRef}`;
        const { error: eventError } = await db.from("payment_events").insert({
          id: eventId,
          type: "qospay.transaction.successful.order",
          payload: { transRef, status: normalized, providerReference: status.providerReference ?? null } as never,
        });
        if (eventError && eventError.code !== "23505") {
          console.error("QOSPAY payment event persistence failed:", eventError.message);
          return new Response("retry", { status: 500 });
        }
        const { error: updateError } = await db.from("orders").update({
          payment_status: "paid",
          payment_reference: transRef,
          updated_at: new Date().toISOString(),
        }).eq("id", order.id).eq("payment_reference", transRef).neq("payment_status", "paid");
        if (updateError) {
          if (!eventError) await db.from("payment_events").delete().eq("id", eventId);
          return new Response("retry", { status: 500 });
        }

        if (order.payment_mode === "platform") {
          const { data: existingIncome, error: incomeLookupError } = await db.from("ledger_entries")
            .select("id").eq("reference", eventId).maybeSingle();
          if (incomeLookupError) return new Response("ledger lookup failed", { status: 500 });
          if (!existingIncome) {
            const { error } = await db.from("ledger_entries").insert({
              tenant_id: order.tenant_id, kind: "income", amount: order.net_amount ?? order.total,
              currency: expectedCurrency, method: "mobile_money", reference: eventId,
              label: `Encaissement QOSPAY commande #${order.number} (net commission)`,
              reconciled: true, occurred_at: new Date().toISOString(),
            });
            if (error) return new Response("income ledger failed", { status: 500 });
          }
          if (Number(order.commission_amount) > 0) {
            const feeRef = `${eventId}_fee`;
            const { data: existingFee, error: feeLookupError } = await db.from("ledger_entries")
              .select("id").eq("reference", feeRef).maybeSingle();
            if (feeLookupError) return new Response("fee lookup failed", { status: 500 });
            if (!existingFee) {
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

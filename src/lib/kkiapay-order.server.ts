import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { verifyKkiapayTransaction } from "@/lib/kkiapay.server";

export type KkiapayOrderSettlement = "paid" | "pending" | "rejected";

function isSuccessfulStatus(value: unknown): boolean {
  return ["SUCCESS", "SUCCESSFUL", "PAID", "COMPLETED"].includes(String(value ?? "").trim().toUpperCase());
}

/** Server-authoritative, idempotent settlement shared by browser return and webhook. */
export async function settleKkiapayOrder(input: {
  orderId: string;
  transactionId: string;
  trackingToken?: string;
  trustedPartnerId?: string;
}): Promise<KkiapayOrderSettlement> {
  const { data: order, error } = await db.from("orders")
    .select("id,number,tenant_id,total,commission_amount,net_amount,commission_rate,payment_mode,payment_status,payment_reference,tracking_token")
    .eq("id", input.orderId)
    .maybeSingle();
  if (error || !order) throw new Error("kkiapay_order_not_found");
  if (input.trackingToken && order.tracking_token !== input.trackingToken) throw new Error("kkiapay_order_token_mismatch");
  const eventId = "kkiapay_" + input.transactionId;
  if (order.payment_status === "paid") {
    if (order.payment_reference !== input.transactionId) throw new Error("kkiapay_order_already_paid_by_other_reference");
    if (order.payment_mode === "platform") {
      const { data: paidTenant, error: paidTenantError } = await db.from("tenants")
        .select("currency").eq("id", order.tenant_id).maybeSingle();
      if (paidTenantError || !paidTenant) throw new Error("kkiapay_tenant_not_found");
      const currency = String(paidTenant.currency ?? "").toUpperCase();
      const { data: existingIncome, error: incomeLookupError } = await db.from("ledger_entries")
        .select("id").eq("reference", eventId).maybeSingle();
      if (incomeLookupError) throw new Error("kkiapay_ledger_lookup_failed");
      if (!existingIncome) {
        const { error: incomeError } = await db.from("ledger_entries").insert({
          tenant_id: order.tenant_id, kind: "income", amount: order.net_amount ?? order.total,
          currency, method: order.payment_method === "card" ? "card" : "mobile_money", reference: eventId,
          label: "Encaissement commande #" + order.number + " KKiaPay (net commission)",
          reconciled: true, occurred_at: new Date().toISOString(),
        });
        if (incomeError) throw new Error("kkiapay_income_ledger_failed");
      }
      if (Number(order.commission_amount) > 0) {
        const feeRef = eventId + "_fee";
        const { data: existingFee, error: feeLookupError } = await db.from("ledger_entries")
          .select("id").eq("reference", feeRef).maybeSingle();
        if (feeLookupError) throw new Error("kkiapay_fee_lookup_failed");
        if (!existingFee) {
          const { error: feeError } = await db.from("ledger_entries").insert({
            tenant_id: order.tenant_id, kind: "fee", amount: order.commission_amount,
            currency, method: order.payment_method === "card" ? "card" : "mobile_money", reference: feeRef,
            label: "Commission ElooGo commande #" + order.number + " (" + order.commission_rate + "%)",
            reconciled: true, occurred_at: new Date().toISOString(),
          });
          if (feeError) throw new Error("kkiapay_fee_ledger_failed");
        }
      }
    }
    return "paid";
  }
  if (order.payment_reference !== "kkiapay:" + order.id) throw new Error("kkiapay_order_intent_mismatch");

  const transaction = await verifyKkiapayTransaction(input.transactionId);
  const returnedId = String(transaction.transactionId ?? transaction.id ?? "");
  const partnerId = String(transaction.partnerId ?? "");
  if (returnedId && returnedId !== input.transactionId) throw new Error("kkiapay_transaction_reference_mismatch");
  if (partnerId && partnerId !== order.id) throw new Error("kkiapay_partner_reference_mismatch");
  if (input.trustedPartnerId && input.trustedPartnerId !== order.id) throw new Error("kkiapay_webhook_partner_mismatch");
  if (!partnerId && input.trustedPartnerId !== order.id) return "pending";
  if (!isSuccessfulStatus(transaction.status) && transaction.isPaymentSucces !== true) {
    const status = String(transaction.status ?? "").trim().toUpperCase();
    if (["FAILED", "FAILURE", "DECLINED", "CANCELLED", "CANCELED", "EXPIRED"].includes(status) || transaction.isPaymentSucces === false) {
      const { error: failedError } = await db.from("orders").update({
        payment_status: "failed",
        updated_at: new Date().toISOString(),
      }).eq("id", order.id).neq("payment_status", "paid");
      if (failedError) throw new Error("kkiapay_order_failure_update_failed");
      return "rejected";
    }
    return "pending";
  }

  const { data: tenant, error: tenantError } = await db.from("tenants")
    .select("currency,name").eq("id", order.tenant_id).maybeSingle();
  if (tenantError || !tenant) throw new Error("kkiapay_tenant_not_found");
  const expectedCurrency = String(tenant.currency ?? "").toUpperCase();
  const actualCurrency = String(transaction.currency ?? "").toUpperCase();
  const actualAmount = Number(transaction.amount);
  if (!expectedCurrency || actualCurrency !== expectedCurrency || !Number.isFinite(actualAmount)
    || Math.abs(actualAmount - Number(order.total)) > 0.000001) {
    await db.rpc("notify_platform_admins", {
      p_event_key: "platform.payment.kkiapay_order_amount_mismatch",
      p_title: "Paiement KKiaPay à vérifier",
      p_body: "Commande #" + order.number + " chez " + String(tenant.name ?? "établissement").slice(0, 100) + " : montant ou devise inattendu.",
    });
    throw new Error("kkiapay_payment_amount_mismatch");
  }

  const { error: eventError } = await db.from("payment_events").insert({
    id: eventId,
    type: "kkiapay.transaction.successful.order",
    payload: { transactionId: input.transactionId, partnerId: order.id, status: transaction.status } as never,
  });
  if (eventError && eventError.code !== "23505") throw new Error("kkiapay_event_persistence_failed");

  const { error: updateError } = await db.from("orders").update({
    payment_status: "paid",
    payment_reference: input.transactionId,
    updated_at: new Date().toISOString(),
  }).eq("id", order.id).neq("payment_status", "paid");
  if (updateError) throw new Error("kkiapay_order_update_failed");

  if (order.payment_mode === "platform") {
    const { data: existingIncome, error: incomeLookupError } = await db.from("ledger_entries")
      .select("id").eq("reference", eventId).maybeSingle();
    if (incomeLookupError) throw new Error("kkiapay_ledger_lookup_failed");
    if (!existingIncome) {
      const { error: incomeError } = await db.from("ledger_entries").insert({
        tenant_id: order.tenant_id, kind: "income", amount: order.net_amount ?? order.total,
        currency: expectedCurrency, method: order.payment_method === "card" ? "card" : "mobile_money", reference: eventId,
        label: "Encaissement commande #" + order.number + " KKiaPay (net commission)",
        reconciled: true, occurred_at: new Date().toISOString(),
      });
      if (incomeError) throw new Error("kkiapay_income_ledger_failed");
    }
    if (Number(order.commission_amount) > 0) {
      const feeRef = eventId + "_fee";
      const { data: existingFee, error: feeLookupError } = await db.from("ledger_entries")
        .select("id").eq("reference", feeRef).maybeSingle();
      if (feeLookupError) throw new Error("kkiapay_fee_lookup_failed");
      if (!existingFee) {
        const { error: feeError } = await db.from("ledger_entries").insert({
          tenant_id: order.tenant_id, kind: "fee", amount: order.commission_amount,
          currency: expectedCurrency, method: order.payment_method === "card" ? "card" : "mobile_money", reference: feeRef,
          label: "Commission ElooGo commande #" + order.number + " (" + order.commission_rate + "%)",
          reconciled: true, occurred_at: new Date().toISOString(),
        });
        if (feeError) throw new Error("kkiapay_fee_ledger_failed");
      }
    }
  }
  return "paid";
}

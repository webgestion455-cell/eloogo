import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { requestQosPayCollection, getQosPayTransactionStatus, qosPayToken, discoverQosPayOperators } from "@/lib/qospay.server";
import { activatePaidPeriod } from "@/lib/activate-plan.server";

type Intent = {
  id: string;
  trans_ref: string;
  tenant_id: string;
  purpose: "subscription" | "domain" | "live_messages";
  amount: number;
  currency_code: string;
  status: string;
  metadata: Record<string, unknown>;
};

export async function createQosPayIntent(input: {
  tenantId: string;
  purpose: Intent["purpose"];
  amount: number;
  currencyCode: string;
  countryCode: string;
  operatorId: string;
  msisdn: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  metadata: Record<string, unknown>;
}) {
  const msisdn = input.msisdn.replace(/[\s()+.-]/g, "");
  const normalizedCountryCode = input.countryCode.trim().toUpperCase();
  const normalizedOperatorId = input.operatorId.trim().toUpperCase();
  const normalizedCurrencyCode = input.currencyCode.trim().toUpperCase();
  const transRef = `ELG-${crypto.randomUUID()}`;
  const { data: intent, error } = await db.from("qospay_payment_intents").insert({
    trans_ref: transRef,
    tenant_id: input.tenantId,
    purpose: input.purpose,
    amount: input.amount,
    currency_code: normalizedCurrencyCode,
    metadata: { ...input.metadata, preflight: { stage: "started", countryCode: normalizedCountryCode, operatorId: normalizedOperatorId, currencyCode: normalizedCurrencyCode } },
    status: "PENDING",
  }).select("id,trans_ref").single();
  if (error || !intent) throw new Error("qospay_intent_create_failed");

  try {
    if (!/^[0-9]{6,24}$/.test(msisdn)) throw new Error("qospay_invalid_msisdn");
    // One authentication token is reused for operator preflight and collection.
    // This avoids a second login during the same checkout (QOSPAY may rate-limit login calls).
    const accessToken = await qosPayToken();
    const countries = await discoverQosPayOperators(accessToken);
    const country = countries.find((item) =>
      item.countryCode.trim().toUpperCase() === normalizedCountryCode &&
      ["collection", "collectionandfundstransfer"].includes(item.providerServiceType.replace(/[\s_&-]/g, "").toLowerCase())
    );
    const operator = country?.operators.find((item) => item.operatorId.trim().toUpperCase() === normalizedOperatorId);
    const currencyAvailable = country?.currencies.some((currency) => currency.trim().toUpperCase() === normalizedCurrencyCode);
    if (!country || !operator || !currencyAvailable) {
      const detail = !country ? "country_or_collection_service_missing" : !operator ? "operator_not_in_discovery" : "currency_not_enabled_for_country";
      await db.from("qospay_payment_intents").update({
        status: "FAILED",
        metadata: { ...input.metadata, preflight: { stage: "rejected", detail, countryCode: normalizedCountryCode, operatorId: normalizedOperatorId, currencyCode: normalizedCurrencyCode, availableCountryCodes: countries.map((item) => item.countryCode), availableOperatorIds: country?.operators.map((item) => item.operatorId) ?? [], availableCurrencies: country?.currencies ?? [] } },
        updated_at: new Date().toISOString(),
      }).eq("id", intent.id);
      throw new Error(detail === "currency_not_enabled_for_country" ? "qospay_currency_not_supported" : detail === "country_or_collection_service_missing" ? "qospay_country_service_not_available" : "qospay_operator_not_available");
    }
    await db.from("qospay_payment_intents").update({
      metadata: { ...input.metadata, preflight: { stage: "passed", countryCode: normalizedCountryCode, operatorId: operator.operatorId, currencyCode: normalizedCurrencyCode } },
      updated_at: new Date().toISOString(),
    }).eq("id", intent.id);
    const response = await requestQosPayCollection({
      amount: input.amount,
      transRef,
      msisdn,
      operatorId: operator.operatorId,
      countryCode: country.countryCode,
      currencyCode: normalizedCurrencyCode,
      firstName: input.firstName,
      lastName: input.lastName,
      customerEmail: input.email,
      accessToken,
    });
    const data = response ?? {};
    const immediate = String(data.code ?? "").trim();
    if (immediate === "00" || immediate === "0" || ["SUCCESS", "SUCCESSFUL"].includes(String(data.userMessage ?? "").toUpperCase())) {
      // The provider's own status endpoint remains the source of truth, even for immediate success.
      await db.from("qospay_payment_intents").update({ provider_reference: String(data.responseData?.reference ?? "") || null }).eq("id", intent.id);
    }
    const instructionKeys = ["bank_name", "account_number", "account_name", "amountToPay", "currency", "status", "reference", "instructions", "payment_instructions", "message"];
    const paymentInstructions = Object.fromEntries(
      instructionKeys.flatMap((key) => {
        const value = data.responseData?.[key];
        return value == null || (typeof value !== "string" && typeof value !== "number")
          ? []
          : [[key, String(value).slice(0, 180)]];
      }),
    );
    const { error: responseSaveError } = await db.from("qospay_payment_intents").update({
      provider_reference: typeof data.responseData?.reference === "string" ? data.responseData.reference : null,
      metadata: { ...input.metadata, provider_instructions: paymentInstructions },
      updated_at: new Date().toISOString(),
    }).eq("id", intent.id);
    if (responseSaveError) console.error("QOSPAY response metadata could not be saved", responseSaveError.message);
    return {
      status: "pending" as const,
      transRef,
      continuationUrl: typeof data.continuationUrl === "string" && /^https:\/\//i.test(data.continuationUrl) ? data.continuationUrl : null,
      providerMessage: typeof data.userMessage === "string" ? data.userMessage.slice(0, 160) : null,
      paymentInstructions,
    };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("qospay_")) {
      const failureUpdate: Record<string, unknown> = {
        status: "FAILED",
        updated_at: new Date().toISOString(),
      };
      // Keep the detailed preflight payload (including available countries/operators)
      // already persisted above; do not replace it with the generic UI error code.
      if (!["qospay_operator_not_available", "qospay_country_service_not_available", "qospay_currency_not_supported"].includes(error.message)) {
        failureUpdate.metadata = { ...input.metadata, diagnostic: { stage: "collection_or_preflight", code: error.message } };
      }
      await db.from("qospay_payment_intents").update(failureUpdate).eq("id", intent.id);
      throw error;
    }
    // A network timeout has an ambiguous outcome: keep the same reference pending
    // so reconciliation can determine whether QOSPAY accepted the collection.
    console.error("QOSPAY collection outcome is ambiguous; keeping reference pending", { transRef });
    return { status: "pending" as const, transRef, continuationUrl: null, providerMessage: "Vérification du statut en cours", paymentInstructions: {} };
  }
}

export async function reconcileQosPayIntent(transRef: string) {
  if (!/^ELG-[0-9a-f-]{36}$/i.test(transRef)) throw new Error("invalid_qospay_reference");
  const { data: intent, error } = await db.from("qospay_payment_intents")
    .select("id,trans_ref,tenant_id,purpose,amount,currency_code,status,metadata")
    .eq("trans_ref", transRef).maybeSingle();
  if (error || !intent) return { status: "unknown" as const };
  if (intent.status === "SUCCESSFUL" || intent.status === "FAILED" || intent.status === "REVERSAL_REVIEW_REQUIRED") {
    return { status: intent.status.toLowerCase() as "successful" | "failed" | "reversal_review_required" };
  }

  let remote: Awaited<ReturnType<typeof getQosPayTransactionStatus>>;
  try { remote = await getQosPayTransactionStatus(transRef); }
  catch (error) {
    if (error instanceof Error && error.message === "qospay_provider_error") return { status: "pending" as const };
    throw error;
  }
  if (remote.transRef !== transRef) throw new Error("qospay_reference_mismatch");
  const remoteStatus = String(remote.status ?? "").toUpperCase();
  if (remoteStatus === "PENDING") return { status: "pending" as const };
  if (remoteStatus === "REVERSAL_REVIEW_REQUIRED") {
    await db.from("qospay_payment_intents").update({ status: remoteStatus, updated_at: new Date().toISOString() }).eq("id", intent.id).eq("status", "PENDING");
    return { status: "reversal_review_required" as const };
  }
  if (remoteStatus === "FAILED") {
    await db.from("qospay_payment_intents").update({ status: "FAILED", updated_at: new Date().toISOString() }).eq("id", intent.id).eq("status", "PENDING");
    if (intent.purpose === "live_messages" && typeof intent.metadata?.purchase_id === "string") {
      await db.from("tenant_live_message_purchases").update({ status: "failed" }).eq("id", intent.metadata.purchase_id).eq("status", "pending");
    }
    return { status: "failed" as const };
  }
  if (remoteStatus !== "SUCCESSFUL") return { status: "pending" as const };

  const requestedAmount = Number(remote.requestedAmount);
  if (!Number.isFinite(requestedAmount) || Math.round(requestedAmount * 100) !== Math.round(Number(intent.amount) * 100)) {
    console.error("QOSPAY payment amount mismatch", { transRef, expected: intent.amount, actual: remote.requestedAmount });
    throw new Error("qospay_amount_mismatch");
  }

  const meta = (intent.metadata ?? {}) as Record<string, unknown>;
  const providerReference = remote.providerReference ?? transRef;
  if (intent.purpose === "live_messages") {
    const purchaseId = String(meta.purchase_id ?? "");
    const quantity = Number(meta.quantity);
    if (!/^[0-9a-f-]{36}$/i.test(purchaseId) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000000) {
      throw new Error("qospay_invalid_live_purchase");
    }
    const { data: purchase, error: purchaseError } = await db.from("tenant_live_message_purchases")
      .select("id,tenant_id,message_quantity,total_fcfa,status")
      .eq("id", purchaseId).maybeSingle();
    if (purchaseError || !purchase || purchase.tenant_id !== intent.tenant_id ||
      Number(purchase.message_quantity) !== quantity || Number(purchase.total_fcfa) !== requestedAmount) {
      throw new Error("qospay_live_purchase_mismatch");
    }
    const { error: creditError } = await db.rpc("confirm_live_message_purchase", {
      p_purchase_id: purchaseId,
      p_provider_reference: `qospay_${providerReference}`,
      p_paid_amount: requestedAmount,
    });
    if (creditError) throw new Error("qospay_live_credit_failed");
  } else if (intent.purpose === "domain") {
    const domainId = String(meta.domain_id ?? "");
    const years = Number(meta.years);
    if (!/^[0-9a-f-]{36}$/i.test(domainId) || !Number.isInteger(years) || years < 1 || years > 5) {
      throw new Error("qospay_invalid_domain_purchase");
    }
    const paymentRef = `qospay_${providerReference}`;
    const { data: existingDomain, error: domainLookupError } = await db.from("domains")
      .select("status,payment_ref").eq("id", domainId).maybeSingle();
    if (domainLookupError || !existingDomain) throw new Error("qospay_domain_lookup_failed");
    const alreadyFulfilled = existingDomain.payment_ref === paymentRef &&
      ["pending_dns", "active"].includes(String(existingDomain.status));
    if (!alreadyFulfilled) {
      const { fulfillDomainOrder } = await import("@/lib/registrar.server");
      const fulfilled = await fulfillDomainOrder({ domainId, paymentRef, paidAmount: requestedAmount, currency: intent.currency_code, years });
      if (!fulfilled) throw new Error("qospay_domain_fulfillment_failed");
    }
  } else {
    const ref = String(meta.ref ?? "");
    const [tenantId, planCode, cycle] = ref.split(":");
    if (!tenantId || !["pro", "business"].includes(planCode ?? "") || !["monthly", "yearly"].includes(cycle ?? "")) {
      throw new Error("qospay_subscription_reference_missing");
    }
    const { data: price, error: priceError } = await db.from("plan_prices")
      .select("currency,monthly,yearly").eq("plan_code", planCode).eq("region", "africa").maybeSingle();
    const expectedAmount = Number(cycle === "yearly" ? price?.yearly : price?.monthly);
    if (priceError || !price || String(price.currency).toUpperCase() !== intent.currency_code ||
      Math.round(expectedAmount * 100) !== Math.round(requestedAmount * 100)) {
      throw new Error("qospay_subscription_amount_mismatch");
    }
    const activated = await activatePaidPeriod({
      eventId: `qospay_${providerReference}`,
      provider: "qospay",
      ref,
      amount: requestedAmount,
      currency: intent.currency_code,
      payload: { transRef, providerReference, status: remoteStatus, amount: requestedAmount },
      priceUsd: typeof meta.price_usd === "number" ? meta.price_usd : null,
    });
    if (!activated) throw new Error("qospay_subscription_activation_failed");
  }

  const { error: updateError } = await db.from("qospay_payment_intents").update({
    status: "SUCCESSFUL",
    provider_reference: providerReference,
    confirmed_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).eq("id", intent.id).eq("status", "PENDING");
  if (updateError) throw new Error("qospay_intent_finalize_failed");
  return { status: "successful" as const };
}

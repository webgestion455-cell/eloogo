import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { COUNTRIES } from "@/lib/countries";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { toStripeMinorUnits } from "@/lib/stripe-money";
import { trustedAppOrigin } from "@/lib/trusted-origin.server";
import { resolveFedaPayBase } from "@/lib/fedapay-environment";
import { resolveFedaPayCustomerPhone, resolveFedaPayPhone } from "@/lib/fedapay-customer";
import { getQosPayContinuationUrl, getQosPayFailureMessage, getQosPayTransactionStatus, listQosPayOperators, qosPayCollectionGroups, requestQosPayCollection, resolveQosPayCollectionOperator } from "@/lib/qospay.server";

/**
 * Subscription checkout. Uses Stripe Checkout when STRIPE_SECRET_KEY is configured;
 * otherwise reports "not_configured" honestly (never simulates a payment).
 */
export const createSubscriptionCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), plan: z.enum(["pro", "business"]), cycle: z.enum(["monthly", "yearly"]), region: z.enum(["africa", "europe", "north_america", "world"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "billing.manage" });
    if (!allowed) throw new Error("forbidden");
    const { data: tenantInfo } = await context.supabase.from("tenants").select("slug").eq("id", data.tenantId).maybeSingle();
    if (!tenantInfo?.slug) throw new Error("forbidden");
    const retryTo = `/app/${tenantInfo.slug}/billing?plan=${data.plan}&cycle=${data.cycle}`;
    const key = process.env["STRIPE_SECRET_KEY"];
    const { visibleMethods } = await import("./payment-visibility.server");
    if (!key || !process.env["STRIPE_WEBHOOK_SECRET"] || !(await visibleMethods()).card) return { status: "not_configured" as const };
    const [{ data: plan }, { data: regionalPrice }] = await Promise.all([
      context.supabase.from("plans").select("name").eq("code", data.plan).single(),
      context.supabase.from("plan_prices").select("currency, monthly, yearly").eq("plan_code", data.plan).eq("region", data.region).single(),
    ]);
    if (!plan || !regionalPrice) throw new Error("invalid_plan");
    const amount = Number(data.cycle === "yearly" ? regionalPrice.yearly : regionalPrice.monthly);
    const currency = String(regionalPrice.currency).toUpperCase();
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("invalid_plan");
    const stripeAmount = toStripeMinorUnits(amount, currency);
    const origin = trustedAppOrigin();
    const body = new URLSearchParams({
      mode: "subscription",
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": currency.toLowerCase(),
      "line_items[0][price_data][unit_amount]": String(stripeAmount),
      "line_items[0][price_data][recurring][interval]": data.cycle === "yearly" ? "year" : "month",
      "line_items[0][price_data][product_data][name]": `ElooGo ${plan.name}`,
      client_reference_id: data.tenantId,
      "metadata[tenant_id]": data.tenantId, "metadata[plan]": data.plan, "metadata[cycle]": data.cycle, "metadata[region]": data.region, "metadata[currency]": currency,
      "subscription_data[metadata][tenant_id]": data.tenantId, "subscription_data[metadata][plan]": data.plan, "subscription_data[metadata][cycle]": data.cycle, "subscription_data[metadata][region]": data.region, "subscription_data[metadata][currency]": currency,
      success_url: `${origin}/paiement/attente?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/paiement/annule?retry_to=${encodeURIComponent(retryTo)}`,
    });
    const r = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": `${data.tenantId}-${data.plan}-${data.cycle}-${data.region}-${Math.floor(Date.now() / 60000)}` }, body,
    });
    const j = (await r.json()) as { url?: string; error?: { message: string } };
    if (!r.ok || !j.url) { console.error("stripe checkout", j.error?.message); throw new Error("payment_provider_error"); }
    return { status: "redirect" as const, url: j.url };
  });

export const paymentsConfigured = createServerFn({ method: "GET" }).handler(async () => {
  const { visibleMethods } = await import("./payment-visibility.server");
  const visible = await visibleMethods();
  // Never block subscription/domain pages on a third-party operator-discovery request.
  // Operator discovery is loaded independently by getQosPayOperators.
  return {
    stripe: Boolean(process.env["STRIPE_SECRET_KEY"] && process.env["STRIPE_WEBHOOK_SECRET"]) && visible.card,
    paypal: Boolean(process.env["PAYPAL_CLIENT_ID"] && process.env["PAYPAL_CLIENT_SECRET"]) && visible.paypal,
    fedapay: false, // Temporarily disabled on the unified checkout while QOSPAY is being validated.
    qospay: Boolean(process.env["QOSPAY_CLIENT_KEY"] && process.env["QOSPAY_CLIENT_SECRET"]) && visible.mobile_money,
    qosPayOperators: [],
    visible,
  };
});

export const getQosPayOperators = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    if (!process.env["QOSPAY_CLIENT_KEY"] || !process.env["QOSPAY_CLIENT_SECRET"]) return [];
    try {
      const { data: tenant } = await context.supabase.from("tenants").select("country").eq("id", data.tenantId).maybeSingle();
      const countryValue = String(tenant?.country ?? "").trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      const country = COUNTRIES.find((item) => item.code.toLowerCase() === countryValue || item.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() === countryValue);
      if (!country || country.currency !== "XOF") return [];
      const groups = qosPayCollectionGroups(await listQosPayOperators(), country.code);
      return groups.flatMap((group) => (group.operators ?? []).map((operator) => ({
        countryCode: group.countryCode,
        name: group.name,
        currencyCode: group.currencies?.[0] ?? "",
        operatorId: operator.operatorId,
        description: operator.description || operator.operatorId,
      })));
    } catch (error) {
      console.error("QOSPAY operator discovery unavailable:", {
        errorName: error instanceof Error ? error.name : "unknown",
        httpStatus: error && typeof error === "object" && "httpStatus" in error ? error.httpStatus : undefined,
        responseCode: error && typeof error === "object" && "responseCode" in error ? error.responseCode : undefined,
      });
      // Preserve the distinction between a successful empty operator list and
      // an API/authentication/network failure. The checkout UI can then explain
      // that discovery failed instead of falsely claiming no routes exist.
      throw new Error("qospay_operator_discovery_failed");
    }
  });


/** Authenticated status check and reconciliation for ElooGo-originated QOSPAY collections. */
export const getQosPayPaymentStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    tenantId: z.string().uuid(),
    type: z.enum(["subscription", "domain", "live"]),
    transRef: z.string().trim().min(8).max(100),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const tenantKey = data.tenantId.replace(/-/g, "").toLowerCase();
    const permission = data.type === "domain" ? "settings.manage" : "billing.manage";
    const { data: allowed, error: permissionError } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: permission });
    if (permissionError || !allowed) throw new Error("forbidden");

    if (data.type === "subscription") {
      const match = /^ELOOGO_PLAN_([0-9a-f]{32})_(pro|business)_(monthly|yearly)_([a-z0-9]{12,16})$/i.exec(data.transRef);
      if (!match || match[1].toLowerCase() !== tenantKey) throw new Error("forbidden");
    } else if (data.type === "domain") {
      const match = /^ELOOGO_DOMAIN_([0-9a-f-]{36})_([1-5])_([a-z0-9]{16})$/i.exec(data.transRef);
      if (!match) throw new Error("forbidden");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: domain } = await supabaseAdmin.from("domains").select("tenant_id").eq("id", match[1]).maybeSingle();
      if (!domain || domain.tenant_id !== data.tenantId) throw new Error("forbidden");
    } else {
      const legacyMatch = /^ELOOGO_LIVE_([0-9a-f-]{36})$/i.exec(data.transRef);
      const compactMatch = /^ELG[0-9A-F]{15}$/i.test(data.transRef);
      if (!legacyMatch && !compactMatch) throw new Error("forbidden");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const purchaseQuery = supabaseAdmin.from("tenant_live_message_purchases").select("tenant_id");
      const { data: purchase } = legacyMatch
        ? await purchaseQuery.eq("id", legacyMatch[1]).maybeSingle()
        : await purchaseQuery.eq("provider_reference", data.transRef).maybeSingle();
      if (!purchase || purchase.tenant_id !== data.tenantId) throw new Error("forbidden");
    }

    const status = await getQosPayTransactionStatus(data.transRef);
    if (status.transRef && status.transRef !== data.transRef) throw new Error("qospay_reference_mismatch");
    const normalized = String(status.status ?? "UNKNOWN").toUpperCase();
    const responseCode = String(status.responseCode ?? "").trim();
    const providerReference = status.providerReference == null ? null : String(status.providerReference);
    // QOSPAY sandbox transactions return synthetic *_TEST references and never
    // send a USSD push. Never reconcile or fulfill these as real customer payments.
    const testMode = Boolean(providerReference && /_TEST$/i.test(providerReference));
    const currencyCode = String(status.currencyCode ?? "").toUpperCase();
    const requestedAmount = Number(status.requestedAmount ?? status.amount);
    const insufficientFunds = ["529", "10"].includes(responseCode)
      || /INSUFFICIENT|LOW.?BALANCE/i.test(String(status.responseMessage ?? status.message ?? ""));
    const providerReviewRequired = responseCode === "33";
    const verifiableSuccess = normalized === "SUCCESSFUL"
      && !testMode
      && !providerReviewRequired
      && !insufficientFunds
      && Boolean(currencyCode)
      && Number.isFinite(requestedAmount)
      && requestedAmount > 0;
    const customerStatus = testMode ? "TEST_MODE"
      : insufficientFunds ? "INSUFFICIENT_FUNDS"
      : providerReviewRequired ? "PROVIDER_REVIEW_REQUIRED"
      : normalized === "SUCCESSFUL" && !verifiableSuccess ? "UNVERIFIED_SUCCESS"
      : normalized;
    if (testMode && data.type === "live") {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error: testPurchaseError } = await supabaseAdmin.from("tenant_live_message_purchases")
        .update({ status: "failed" })
        .eq("tenant_id", data.tenantId)
        .eq("provider_reference", data.transRef)
        .eq("status", "pending");
      if (testPurchaseError) console.error("QOSPAY sandbox purchase cleanup failed", { transRef: data.transRef, code: testPurchaseError.code });
    }
    const customerMessage = testMode
      ? "QOSPAY a renvoyé une transaction de test. Le mode test n'envoie aucune demande USSD sur la SIM : les identifiants de production QOSPAY sont nécessaires pour recevoir la confirmation."
      : insufficientFunds
      ? "Solde insuffisant sur votre compte Mobile Money. Rechargez votre compte puis réessayez."
      : providerReviewRequired
      ? "QOSPAY demande une vérification de cette transaction auprès de son support. Ne relancez pas le paiement tant que le statut n'est pas confirmé."
      : normalized === "SUCCESSFUL" && !verifiableSuccess
      ? "QOSPAY annonce un succès, mais les informations de devise ou de montant sont incomplètes. Le paiement reste non confirmé par ElooGo ; aucun crédit ne sera ajouté."
      : normalized === "FAILED" || normalized === "CANCELLED" || normalized === "CANCELED"
      ? "Le paiement a échoué ou a été annulé. Aucun crédit ElooGo n'a été ajouté."
      : normalized === "REVERSAL_REVIEW_REQUIRED"
      ? "Cette transaction fait l'objet d'une vérification par QOSPAY. Ne relancez pas le paiement."
      : normalized === "PENDING" || normalized === "PROCESSING" || normalized === "INITIATED"
      ? "Demande transmise. Validez-la sur votre téléphone si la notification de votre opérateur est arrivée."
      : "Le statut n'est pas encore confirmé par QOSPAY. Ne relancez pas le paiement avant vérification.";
    let reconciled = false;
    let reconciliationConflict = false;
    if (verifiableSuccess || ["FAILED", "CANCELLED", "CANCELED", "REVERSAL_REVIEW_REQUIRED", "INSUFFICIENT_FUNDS"].includes(customerStatus)) {
      try {
        const response = await fetch(`${trustedAppOrigin()}/api/webhooks/qospay`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transRef: data.transRef }),
          signal: AbortSignal.timeout(15000),
        });
        const reconciliationBody = (await response.text()).trim();
        // The webhook returns HTTP 200 for both a confirmed payment ("ok")
        // and a terminal rejection ("failed"). Only its explicit "ok" body
        // means that fulfillment was safely reconciled.
        reconciled = response.ok && reconciliationBody === "ok";
        reconciliationConflict = response.status === 409;
      } catch (error) {
        console.error("QOSPAY status reconciliation callback unavailable", { transRef: data.transRef, errorName: error instanceof Error ? error.name : "unknown" });
      }
    }
    return {
      status: reconciliationConflict ? "UNVERIFIED_SUCCESS" : customerStatus,
      rawStatus: normalized,
      responseCode,
      currencyCode: currencyCode || null,
      requestedAmount: Number.isFinite(requestedAmount) ? requestedAmount : null,
      providerReference,
      testMode,
      message: reconciliationConflict ? "QOSPAY a renvoyé un succès, mais le montant ou la devise ne correspond pas à la demande initiale. ElooGo n’a pas validé le paiement et n’a ajouté aucun crédit. Contactez le support avant toute nouvelle tentative." : customerMessage,
      reconciled,
    };
  });

/**
 * One-period subscription payment with PayPal or Mobile Money (FedaPay: MTN, Moov, Orange, Wave…).
 * Amount comes from plan_prices (server-side), never from the browser. Reports not_configured without keys.
 */
export const createAltCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), plan: z.enum(["pro", "business"]), cycle: z.enum(["monthly", "yearly"]), region: z.enum(["africa", "europe", "north_america", "world"]), provider: z.enum(["paypal", "fedapay", "qospay"]), qosPhone: z.string().trim().min(8).max(20).optional(), qosOperatorId: z.string().trim().min(1).max(80).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "billing.manage" });
    if (!allowed) throw new Error("forbidden");
    const { data: tenantInfo } = await context.supabase.from("tenants").select("slug").eq("id", data.tenantId).maybeSingle();
    if (!tenantInfo?.slug) throw new Error("forbidden");
    const retryTo = `/app/${tenantInfo.slug}/billing?plan=${data.plan}&cycle=${data.cycle}`;
    const { data: pr } = await context.supabase.from("plan_prices").select("currency, monthly, yearly").eq("plan_code", data.plan).eq("region", data.region).single();
    if (!pr) throw new Error("invalid_plan");
    const amount = Number(data.cycle === "yearly" ? pr.yearly : pr.monthly);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("invalid_plan");
    if ((data.provider === "fedapay" || data.provider === "qospay") && (data.region !== "africa" || String(pr.currency).toUpperCase() !== "XOF")) throw new Error("invalid_payment_region");
    const origin = trustedAppOrigin();
    const ref = `${data.tenantId}:${data.plan}:${data.cycle}`;
    const { visibleMethods } = await import("./payment-visibility.server");
    const vis = await visibleMethods();
    if (data.provider === "fedapay") return { status: "not_configured" as const };
    if (data.provider === "paypal" ? !vis.paypal : !vis.mobile_money) return { status: "not_configured" as const };
    if (data.provider === "qospay" && (!process.env["QOSPAY_CLIENT_KEY"] || !process.env["QOSPAY_CLIENT_SECRET"])) return { status: "not_configured" as const };
    if (data.provider === "fedapay" && !process.env["FEDAPAY_WEBHOOK_SECRET"]) return { status: "not_configured" as const };
    if (data.provider === "paypal") {
      const id = process.env["PAYPAL_CLIENT_ID"], secret = process.env["PAYPAL_CLIENT_SECRET"];
      if (!id || !secret) return { status: "not_configured" as const };
      const base = process.env["PAYPAL_ENV"] === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
      const tok = await fetch(`${base}/v1/oauth2/token`, { method: "POST", headers: { Authorization: `Basic ${btoa(`${id}:${secret}`)}`, "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" });
      const { access_token } = (await tok.json()) as { access_token?: string };
      if (!access_token) throw new Error("payment_provider_error");
      const currency = pr.currency === "XOF" ? "EUR" : pr.currency; // PayPal does not settle XOF
      const value = pr.currency === "XOF" ? (amount / 655.957).toFixed(2) : amount.toFixed(2);
      const r = await fetch(`${base}/v2/checkout/orders`, { method: "POST", headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json", "PayPal-Request-Id": `${ref}:${Math.floor(Date.now() / 60000)}` },
        body: JSON.stringify({ intent: "CAPTURE", purchase_units: [{ custom_id: ref, description: `ElooGo ${data.plan} (${data.cycle})`, amount: { currency_code: currency, value } }],
          application_context: { return_url: `${origin}/api/public/paypal-return?retry_to=${encodeURIComponent(retryTo)}`, cancel_url: `${origin}/paiement/annule?retry_to=${encodeURIComponent(retryTo)}`, brand_name: "ElooGo" } }) });
      const j = (await r.json()) as { links?: { rel: string; href: string }[] };
      const url = j.links?.find((l) => l.rel === "approve")?.href;
      if (!url) throw new Error("payment_provider_error");
      return { status: "redirect" as const, url };
    }
    if (data.provider === "qospay") {
      if (!process.env["QOSPAY_CLIENT_KEY"] || !process.env["QOSPAY_CLIENT_SECRET"]) return { status: "not_configured" as const };
      const { data: tenantContact } = await context.supabase.from("tenants").select("phone,country").eq("id", data.tenantId).maybeSingle();
      const phone = data.qosPhone ? resolveFedaPayPhone(data.qosPhone, tenantContact?.country) : resolveFedaPayCustomerPhone(tenantContact?.phone, tenantContact?.country, (context.claims as { phone?: string } | undefined)?.phone);
      if (!phone) throw new Error("payment_phone_required");
      const route = await resolveQosPayCollectionOperator(tenantContact?.country, data.qosOperatorId);
      if (!route) throw new Error("qospay_operator_unavailable");
      const transRef = "ELOOGO_PLAN_" + data.tenantId.replace(/-/g, "") + "_" + data.plan + "_" + data.cycle + "_" + crypto.randomUUID().replace(/-/g, "").slice(0, 12);
      const names = String(context.claims?.email ?? "Client").split("@")[0]?.split(/[._-]/).filter(Boolean) ?? ["Client"];
      try {
        const collection = await requestQosPayCollection({
          amount: String(Math.round(amount)),
          transRef,
          msisdn: phone.number.replace(/\D/g, ""),
          operatorId: route.operatorId,
          countryCode: route.countryCode,
          currencyCode: route.currencyCode,
          firstName: names[0] || "Client",
          lastName: names.slice(1).join(" ") || "ElooGo",
          customerEmail: context.claims?.email ?? undefined,
        });
        const continuationUrl = getQosPayContinuationUrl(collection);
        return {
          status: "pending" as const,
          ...(continuationUrl ? { continuationUrl } : {}),
          reference: transRef,
          message: collection.userMessage ?? "Demande de paiement envoyée.",
          instructions: collection.responseData ?? null,
        };
      } catch (error) {
        if (error && typeof error === "object" && "responseCode" in error && error.responseCode === "PERSISTENCE_FAILED") throw new Error("qospay_intent_persistence_failed");
        if (error && typeof error === "object" && "httpStatus" in error && [401, 403].includes(Number(error.httpStatus))) throw new Error("qospay_authentication_failed");
        if (error && typeof error === "object" && "responseCode" in error && "httpStatus" in error && Number(error.httpStatus) === 200 && String(error.responseCode ?? "") === "33") {
          return { status: "pending" as const, reference: transRef, message: getQosPayFailureMessage(error) };
        }
        if (error && typeof error === "object" && "responseCode" in error && "httpStatus" in error && Number(error.httpStatus) === 200 && ["400", "529", "527", "849", "515", "682", "100", "-1", "401", "8", "10", "7", "30", "4", "95"].includes(String(error.responseCode ?? ""))) {
          return { status: "failed" as const, reference: transRef, message: getQosPayFailureMessage(error) };
        }
        // A timeout or provider error can have an unknown financial outcome.
        // Keep the same reference available for status reconciliation; never
        // create a second collection automatically.
        console.error("QOSPAY subscription collection outcome requires reconciliation", {
          transRef,
          errorName: error instanceof Error ? error.name : "unknown",
          httpStatus: error && typeof error === "object" && "httpStatus" in error ? error.httpStatus : undefined,
        });
        return { status: "pending" as const, reference: transRef, message: "Demande transmise. Vérification du statut en cours." };
      }
    }
    const key = process.env["FEDAPAY_SECRET_KEY"];
    if (!key) return { status: "not_configured" as const };
    const base = resolveFedaPayBase(process.env["FEDAPAY_ENV"], key);
    const { data: tenantContact } = await context.supabase.from("tenants").select("phone,country").eq("id", data.tenantId).maybeSingle();
    const claimPhone = (context.claims as typeof context.claims & { phone?: string })?.phone;
    const phoneNumber = resolveFedaPayCustomerPhone(tenantContact?.phone, tenantContact?.country, claimPhone);
    const email = context.claims?.email ?? "";
    if (!email) throw new Error("payment_email_required");
    if (!phoneNumber) throw new Error("payment_phone_required");
    let transactionResponse: Response;
    try {
      transactionResponse = await fetch(`${base}/v1/transactions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          description: `ElooGo ${data.plan} (${data.cycle})`,
          items: 1,
          amount: Math.round(amount),
          currency: { iso: "XOF" },
          callback_url: `${origin}/api/public/fedapay-return?retry_to=${encodeURIComponent(retryTo)}`,
          customer: { email, firstname: "Client", lastname: "ElooGo", phone_number: phoneNumber },
          custom_metadata: { ref, plan: data.plan, cycle: data.cycle, region: data.region, amount: Math.round(amount), currency: "XOF" },
        }),
      });
    } catch (error) {
      console.error("FedaPay subscription transaction request failed", error instanceof Error ? error.name : "unknown");
      throw new Error("payment_provider_unavailable");
    }
    const transactionJson = await transactionResponse.json().catch(() => null) as Record<string, any> | null;
    const transaction = transactionJson?.["v1/transaction"]
      ?? transactionJson?.transaction
      ?? transactionJson?.data?.transaction
      ?? transactionJson?.data
      ?? transactionJson;
    const tid = transaction?.id;
    if (!transactionResponse.ok || !tid) {
      console.error("FedaPay subscription transaction rejected", {
        status: transactionResponse.status,
        providerMessage: transactionJson?.message,
        hasErrors: Boolean(transactionJson?.errors),
      });
      throw new Error("payment_provider_error");
    }

    let tokenResponse: Response;
    try {
      tokenResponse = await fetch(`${base}/v1/transactions/${tid}/token`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      console.error("FedaPay subscription token request failed", error instanceof Error ? error.name : "unknown");
      throw new Error("payment_provider_unavailable");
    }
    const tokenJson = await tokenResponse.json().catch(() => null) as Record<string, any> | null;
    const tokenRoot = tokenJson?.["v1/token"]
      ?? (typeof tokenJson?.token === "object" ? tokenJson.token : undefined)
      ?? tokenJson?.data?.token;
    const tokenValue = typeof tokenJson?.token === "string" ? tokenJson.token : tokenRoot?.token;
    const paymentUrl = tokenJson?.url ?? tokenRoot?.url ?? tokenJson?.data?.url
      ?? (typeof tokenValue === "string" ? `https://fpay.li/${tokenValue}` : null);
    if (!tokenResponse.ok || !paymentUrl || !/^https:\/\//i.test(paymentUrl)) {
      console.error("FedaPay subscription token rejected", {
        status: tokenResponse.status,
        providerMessage: tokenJson?.message,
        hasErrors: Boolean(tokenJson?.errors),
      });
      throw new Error("payment_provider_error");
    }
    return { status: "redirect" as const, url: paymentUrl };
  });

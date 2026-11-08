import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizePaymentCountry } from "@/lib/payment-routing";
import { toStripeMinorUnits } from "@/lib/stripe-money";
import { trustedAppOrigin } from "@/lib/trusted-origin.server";
import { resolveFedaPayBase } from "@/lib/fedapay-environment";
import { resolveFedaPayCustomerPhone } from "@/lib/fedapay-customer";
import {
  createQosPayTransactionReference,
  getQosPayTransactionStatus,
  normalizeQosPayTransactionStatus,
  normalizeQosPayMsisdn,
  listQosPayOperators,
  qosPayCollectionGroups,
  requestQosPayCollection,
  resolveQosPayCollectionOperator,
} from "@/lib/qospay.server";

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
    const { data: tenantInfo } = await context.supabase.from("tenants").select("slug,country,phone").eq("id", data.tenantId).maybeSingle();
    if (!tenantInfo?.slug) throw new Error("forbidden");
    const retryTo = `/app/${tenantInfo.slug}/billing?plan=${data.plan}&cycle=${data.cycle}`;

    // QOSPAY subscriptions use the explicit Merchant API collection flow below.
    // This generic checkout handler remains available for card/Stripe only.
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

/** Superadmin-only live credential/operator check for the QosPay Merchant API. */
export const verifyQosPayConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({}).parse(d))
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    try {
      const groups = await listQosPayOperators();
      const beninGroups = qosPayCollectionGroups(groups, "BJ");
      const operators = beninGroups.flatMap((group) => group.operators);
      if (!operators.length) throw new Error("QOSPAY_BENIN_COLLECTION_NOT_AVAILABLE");

      const methods = new Set<string>();
      for (const operator of operators) {
        const label = (operator.operatorId + " " + (operator.description ?? "")).toUpperCase();
        if (/MTN/.test(label)) methods.add("mtn_momo");
        else if (/MOOV/.test(label)) methods.add("moov_money");
        else if (/CELTIIS|SBIN/.test(label)) methods.add("celtiis_cash");
      }
      const now = new Date().toISOString();
      // API authentication/operator discovery is not proof that the merchant account
      // is approved for live collections. Preserve account_status until QOSIC confirms it.
      const { error: providerError } = await supabaseAdmin.from("payment_providers").update({
        api_status: "connected", last_checked_at: now, last_error: null, updated_at: now,
      }).eq("id", "qospay");
      if (providerError) throw new Error("QOSPAY_PROVIDER_STATUS_PERSIST_FAILED");

      if (methods.size) {
        const rows = Array.from(methods).map((method_id) => ({
          provider_id: "qospay", country_code: "BJ", method_id, currency: "XOF",
          // Discovery proves technical availability in the API catalogue, not
          // commercial/live merchant authorization or settlement eligibility.
          coverage_status: "needs_confirmation", enabled: false,
          source_url: "https://api.qosgateway.qosic.net/qospay/api/v1/payment/operators/list", checked_at: now,
        }));
        const { error } = await supabaseAdmin.from("provider_payment_methods").upsert(rows, {
          onConflict: "provider_id,country_code,method_id,currency",
        });
        if (error) throw new Error("QOSPAY_METHOD_COVERAGE_PERSIST_FAILED");
      }
      const { error: countryError } = await supabaseAdmin.from("payment_countries").upsert({
        provider_id: "qospay", merchant_country: "BJ", payer_country: "BJ", settlement_country: "BJ",
        currency: "XOF", coverage_status: "needs_confirmation", source_url: "https://api.qosgateway.qosic.net/qospay/api/v1/payment/operators/list",
        checked_at: now, enabled: false,
      }, { onConflict: "provider_id,merchant_country,payer_country,currency" });
      if (countryError) throw new Error("QOSPAY_COUNTRY_COVERAGE_PERSIST_FAILED");

      await supabaseAdmin.from("payment_audit_logs").insert({
        actor_id: context.userId, action: "payment.provider.qospay.connection_verified",
        entity_type: "payment_provider", entity_id: "qospay",
        new_value: { operatorCount: operators.length, confirmedMethods: Array.from(methods), checkedAt: now },
      });
      return { ok: true as const, operatorCount: operators.length, methods: Array.from(methods), checkedAt: now };
    } catch (error) {
      const safeMessage = error instanceof Error && error.message.startsWith("QOSPAY_")
        ? error.message : "QOSPAY_API_CONNECTION_FAILED";
      const now = new Date().toISOString();
      await supabaseAdmin.from("payment_providers").update({
        api_status: "error", last_checked_at: now, last_error: safeMessage, updated_at: now,
      }).eq("id", "qospay");
      await supabaseAdmin.from("payment_audit_logs").insert({
        actor_id: context.userId, action: "payment.provider.qospay.connection_failed",
        entity_type: "payment_provider", entity_id: "qospay",
        new_value: { error: safeMessage, checkedAt: now },
      });
      return { ok: false as const, error: safeMessage, checkedAt: now };
    }
  });

export const paymentsConfigured = createServerFn({ method: "GET" }).handler(async () => {
  const { visibleMethods } = await import("./payment-visibility.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const visible = await visibleMethods();
  const { data: providers } = await supabaseAdmin.from("payment_providers")
    .select("id,enabled,environment,account_status,api_status,maintenance")
    .in("id", ["fedapay", "kkiapay", "qospay"]);
  const providerReady = (id: string) => {
    const provider = providers?.find((item) => item.id === id);
    return Boolean(provider?.enabled && provider.environment === "live"
      && provider.account_status === "active" && provider.api_status === "connected"
      && !provider.maintenance);
  };
  return {
    stripe: Boolean(process.env["STRIPE_SECRET_KEY"] && process.env["STRIPE_WEBHOOK_SECRET"]) && visible.card,
    paypal: Boolean(process.env["PAYPAL_CLIENT_ID"] && process.env["PAYPAL_CLIENT_SECRET"]) && visible.paypal,
    fedapay: Boolean(process.env["FEDAPAY_SECRET_KEY"] && process.env["FEDAPAY_WEBHOOK_SECRET"] && process.env["FEDAPAY_ENV"] === "live") && providerReady("fedapay") && visible.mobile_money,
    qospay: Boolean(process.env["QOSPAY_CLIENT_KEY"] && process.env["QOSPAY_CLIENT_SECRET"]) && providerReady("qospay") && visible.mobile_money,
    kkiapay: Boolean(process.env["KKIAPAY_PUBLIC_KEY"] && process.env["KKIAPAY_PRIVATE_KEY"] && process.env["KKIAPAY_SECRET"] && process.env["KKIAPAY_WEBHOOK_SECRET"] && process.env["KKIAPAY_ENV"] === "live") && providerReady("kkiapay"),
    visible,
  };
});

/**
 * One-period subscription payment with PayPal or Mobile Money (FedaPay: MTN, Moov, Orange, Wave…).
 * Amount comes from plan_prices (server-side), never from the browser. Reports not_configured without keys.
 */
export const createAltCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), plan: z.enum(["pro", "business"]), cycle: z.enum(["monthly", "yearly"]), region: z.enum(["africa", "europe", "north_america", "world"]), provider: z.enum(["paypal", "fedapay"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "billing.manage" });
    if (!allowed) throw new Error("forbidden");
    const { data: tenantInfo } = await context.supabase.from("tenants").select("slug,country").eq("id", data.tenantId).maybeSingle();
    if (!tenantInfo?.slug) throw new Error("forbidden");
    if (data.provider === "fedapay" && normalizePaymentCountry(String(tenantInfo.country ?? "")) === "BJ") throw new Error("qospay_required_for_benin");
    const retryTo = `/app/${tenantInfo.slug}/billing?plan=${data.plan}&cycle=${data.cycle}`;
    const { data: pr } = await context.supabase.from("plan_prices").select("currency, monthly, yearly").eq("plan_code", data.plan).eq("region", data.region).single();
    if (!pr) throw new Error("invalid_plan");
    const amount = Number(data.cycle === "yearly" ? pr.yearly : pr.monthly);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("invalid_plan");
    if (data.provider === "fedapay" && (data.region !== "africa" || String(pr.currency).toUpperCase() !== "XOF")) throw new Error("invalid_payment_region");
    const origin = trustedAppOrigin();
    const ref = `${data.tenantId}:${data.plan}:${data.cycle}`;
    const { visibleMethods } = await import("./payment-visibility.server");
    const vis = await visibleMethods();
    if (data.provider === "paypal" ? !vis.paypal : !vis.mobile_money) return { status: "not_configured" as const };
    if (data.provider === "fedapay") {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: provider } = await supabaseAdmin.from("payment_providers")
        .select("enabled,environment,account_status,api_status,maintenance").eq("id", "fedapay").maybeSingle();
      if (!provider?.enabled || provider.environment !== "live" || process.env["FEDAPAY_ENV"] !== "live" || provider.account_status !== "active"
        || provider.api_status !== "connected" || provider.maintenance) return { status: "not_configured" as const };
    }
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


/** Live QOSPAY collection operators, discovered server-side for the tenant's country. */
export const getQosPaySubscriptionOperators = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "billing.manage" });
    if (!allowed) throw new Error("forbidden");
    const { data: tenant } = await context.supabase.from("tenants").select("country").eq("id", data.tenantId).maybeSingle();
    const country = normalizePaymentCountry(String(tenant?.country ?? ""));
    if (country !== "BJ") return { operators: [] as Array<{ id: string; label: string }> };
    const groups = qosPayCollectionGroups(await listQosPayOperators(), "BJ");
    return {
      operators: groups.flatMap((group) => group.operators.map((operator) => ({
        id: operator.operatorId,
        label: operator.description || operator.operatorId,
      }))),
    };
  });

/** Restore the latest unresolved QosPay subscription after a browser refresh or reconnect. */
export const getPendingQosPaySubscription = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "billing.manage" });
    if (!allowed) throw new Error("forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin.from("payment_events").select("payload")
      .eq("type", "qospay.subscription.intent").contains("payload", { tenantId: data.tenantId })
      .order("created_at", { ascending: false }).limit(20);
    if (error) throw new Error("payment_intent_lookup_failed");
    for (const row of rows ?? []) {
      const payload = row.payload as Record<string, unknown>;
      const transRef = String(payload.transRef ?? "");
      const status = String(payload.status ?? "pending");
      if (!/^ELG[0-9A-F]{15}$/i.test(transRef) || !["pending", "review_required"].includes(status)) continue;
      return { transRef, status: status as "pending" | "review_required" };
    }
    return null;
  });

/** Start a QOSPAY Merchant API subscription collection; API acceptance is never treated as payment. */
export const startQosPaySubscriptionCollection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    tenantId: z.string().uuid(),
    plan: z.enum(["pro", "business"]),
    cycle: z.enum(["monthly", "yearly"]),
    region: z.enum(["africa", "europe", "north_america", "world"]),
    operatorId: z.string().min(1).max(80),
    msisdn: z.string().min(8).max(20),
    idempotencyKey: z.string().uuid(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "billing.manage" });
    if (!allowed) throw new Error("forbidden");
    const { data: tenant } = await context.supabase.from("tenants").select("country").eq("id", data.tenantId).maybeSingle();
    if (normalizePaymentCountry(String(tenant?.country ?? "")) !== "BJ") throw new Error("invalid_payment_region");
    const [{ data: price }] = await Promise.all([
      context.supabase.from("plan_prices").select("currency,monthly,yearly").eq("plan_code", data.plan).eq("region", data.region).single(),
    ]);
    if (!price || String(price.currency).toUpperCase() !== "XOF") throw new Error("invalid_payment_currency");
    const amount = Number(data.cycle === "yearly" ? price.yearly : price.monthly);
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("invalid_plan");
    const operator = await resolveQosPayCollectionOperator("BJ", data.operatorId);
    if (!operator) throw new Error("invalid_payment_operator");
    let msisdn: string;
    try { msisdn = normalizeQosPayMsisdn(data.msisdn, "BJ"); }
    catch { throw new Error("invalid_payment_phone"); }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(msisdn));
    const msisdnFingerprint = Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
    const requestId = "qospay_plan_request_" + data.idempotencyKey;
    const { data: previousRequest, error: previousError } = await supabaseAdmin.from("payment_events")
      .select("payload").eq("id", requestId).eq("type", "qospay.subscription.request").maybeSingle();
    if (previousError) throw new Error("payment_intent_lookup_failed");
    if (previousRequest?.payload) {
      const previous = previousRequest.payload as Record<string, unknown>;
      if (String(previous.tenantId) !== data.tenantId || String(previous.plan) !== data.plan
        || String(previous.cycle) !== data.cycle || Number(previous.amount) !== amount
        || String(previous.operatorId) !== operator.operatorId || String(previous.msisdnFingerprint) !== msisdnFingerprint) {
        throw new Error("payment_idempotency_conflict");
      }
      return { status: "pending" as const, transRef: String(previous.transRef), reused: true as const };
    }
    // Claim this client request before any external POST, preventing duplicate debits.
    const transRef = createQosPayTransactionReference();
    const requestPayload = { transRef, tenantId: data.tenantId, plan: data.plan, cycle: data.cycle, amount,
      currency: "XOF", operatorId: operator.operatorId, msisdnFingerprint, idempotencyKey: data.idempotencyKey,
      createdAt: new Date().toISOString(), status: "pending" };
    const { error: requestInsertError } = await supabaseAdmin.from("payment_events").insert({
      id: requestId, type: "qospay.subscription.request", payload: requestPayload as never,
    });
    if (requestInsertError) {
      if (requestInsertError.code === "23505") {
        const { data: raced } = await supabaseAdmin.from("payment_events").select("payload")
          .eq("id", requestId).eq("type", "qospay.subscription.request").maybeSingle();
        const racedPayload = raced?.payload as Record<string, unknown> | undefined;
        if (racedPayload && String(racedPayload.tenantId) === data.tenantId
          && String(racedPayload.plan) === data.plan && String(racedPayload.cycle) === data.cycle
          && Number(racedPayload.amount) === amount && String(racedPayload.operatorId) === operator.operatorId
          && String(racedPayload.msisdnFingerprint) === msisdnFingerprint) {
          return { status: "pending" as const, transRef: String(racedPayload.transRef), reused: true as const };
        }
      }
      throw new Error("payment_intent_persistence_failed");
    }
    const { error: intentError } = await supabaseAdmin.from("payment_events").insert({
      id: "qospay_plan_intent_" + transRef, type: "qospay.subscription.intent", payload: requestPayload as never,
    });
    if (intentError) throw new Error("payment_intent_persistence_failed");
    const email = String(context.claims?.email ?? "").trim();
    try {
      const result = await requestQosPayCollection({ amount: String(amount), transRef, msisdn,
        operatorId: operator.operatorId, countryCode: operator.countryCode, currencyCode: operator.currencyCode,
        customerEmail: email || undefined });
      if (String(result.code ?? "") !== "201") console.warn("QOSPAY collection returned a non-201 acceptance code", { transRef, code: result.code ?? null });
    } catch (error) {
      // A timeout may happen after the provider accepted the debit. Preserve the same reference.
      console.error("QOSPAY collection outcome requires reconciliation", { transRef, errorName: error instanceof Error ? error.name : "unknown",
        responseCode: error && typeof error === "object" && "responseCode" in error ? String(error.responseCode ?? "") : null });
      return { status: "pending" as const, transRef, reconciliationRequired: true as const };
    }
    return { status: "pending" as const, transRef, reused: false as const };
  });

/** Reconcile a pending QOSPAY subscription against the authenticated Merchant API status endpoint. */
export const checkQosPaySubscriptionStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), transRef: z.string().regex(/^ELG[0-9A-F]{15}$/i) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "billing.manage" });
    if (!allowed) throw new Error("forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: intent, error: intentError } = await supabaseAdmin.from("payment_events")
      .select("payload").eq("id", `qospay_plan_intent_${data.transRef}`).eq("type", "qospay.subscription.intent").maybeSingle();
    if (intentError || !intent?.payload) throw new Error("payment_intent_not_found");
    const payload = intent.payload as Record<string, unknown>;
    if (String(payload.tenantId) !== data.tenantId) throw new Error("forbidden");
    const plan = String(payload.plan);
    const cycle = String(payload.cycle);
    if (!["pro", "business"].includes(plan) || !["monthly", "yearly"].includes(cycle)) throw new Error("invalid_payment_intent");
    const status = await getQosPayTransactionStatus(data.transRef);
    if (status.transRef && String(status.transRef) !== data.transRef) throw new Error("payment_reference_mismatch");
    const normalized = normalizeQosPayTransactionStatus(status);
    if (normalized === "PENDING") return { status: "pending" as const };
    if (normalized === "FAILED") {
      const failedPayload = { ...payload, status: "failed", lastCheckedAt: new Date().toISOString() };
      await supabaseAdmin.from("payment_events").update({ payload: failedPayload as never })
        .eq("id", "qospay_plan_intent_" + data.transRef);
      if (typeof payload.idempotencyKey === "string") {
        await supabaseAdmin.from("payment_events").update({ payload: failedPayload as never })
          .eq("id", "qospay_plan_request_" + payload.idempotencyKey);
      }
      return { status: "failed" as const };
    }
    if (normalized !== "SUCCESSFUL") {
      const reviewPayload = { ...payload, status: "review_required", lastCheckedAt: new Date().toISOString() };
      await supabaseAdmin.from("payment_events").update({ payload: reviewPayload as never })
        .eq("id", "qospay_plan_intent_" + data.transRef);
      if (typeof payload.idempotencyKey === "string") {
        await supabaseAdmin.from("payment_events").update({ payload: reviewPayload as never })
          .eq("id", "qospay_plan_request_" + payload.idempotencyKey);
      }
      return { status: "review_required" as const };
    }
    const expected = Number(payload.amount);
    const actual = Number(status.requestedAmount ?? status.amount);
    if (String(payload.currency).toUpperCase() !== "XOF" || String(status.currencyCode ?? "").toUpperCase() !== "XOF" || !Number.isSafeInteger(actual) || actual !== expected) {
      const reviewPayload = { ...payload, status: "review_required", mismatch: true, lastCheckedAt: new Date().toISOString() };
      await supabaseAdmin.from("payment_events").update({ payload: reviewPayload as never })
        .eq("id", "qospay_plan_intent_" + data.transRef);
      if (typeof payload.idempotencyKey === "string") {
        await supabaseAdmin.from("payment_events").update({ payload: reviewPayload as never })
          .eq("id", "qospay_plan_request_" + payload.idempotencyKey);
      }
      throw new Error("payment_amount_mismatch");
    }
    const { activatePaidPeriod } = await import("@/lib/activate-plan.server");
    const activated = await activatePaidPeriod({
      eventId: `qospay_${data.transRef}`,
      provider: "qospay",
      ref: `${data.tenantId}:${plan}:${cycle}`,
      amount: actual,
      currency: "XOF",
      payload: { transRef: data.transRef, status: normalized, providerReference: status.providerReference ?? null },
    });
    if (!activated) return { status: "pending" as const };
    const finalPayload = { ...payload, status: "paid", lastCheckedAt: new Date().toISOString() };
    await supabaseAdmin.from("payment_events").update({ payload: finalPayload as never })
      .eq("id", "qospay_plan_intent_" + data.transRef);
    if (typeof payload.idempotencyKey === "string") {
      await supabaseAdmin.from("payment_events").update({ payload: { ...finalPayload } as never })
        .eq("id", "qospay_plan_request_" + payload.idempotencyKey);
    }
    return { status: "paid" as const };
  });

 
/** Superadmin-only FedaPay API credential check. It verifies read access without creating a charge. */
export const verifyFedaPayConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({}).parse(d))
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date().toISOString();
    try {
      const key = process.env["FEDAPAY_SECRET_KEY"];
      if (!key || !process.env["FEDAPAY_WEBHOOK_SECRET"]) throw new Error("fedapay_not_configured");
      const { verifyFedaPayApiKey } = await import("@/lib/fedapay-health.server");
      const result = await verifyFedaPayApiKey(key, process.env["FEDAPAY_ENV"]);
      // A valid API key may have no transactions yet; an empty list is still authenticated.
      const { error } = await supabaseAdmin.from("payment_providers").update({
        api_status: "connected", last_checked_at: now, last_error: null, updated_at: now,
      }).eq("id", "fedapay");
      if (error) throw new Error("fedapay_status_persist_failed");
      await supabaseAdmin.from("payment_audit_logs").insert({
        actor_id: context.userId, action: "payment.provider.fedapay.connection_verified",
        entity_type: "payment_provider", entity_id: "fedapay",
        new_value: { authenticated: result.authenticated, resource: result.resource, sampleCount: result.sampleCount, checkedAt: now },
      });
      return { ok: true as const, resource: result.resource, sampleCount: result.sampleCount, checkedAt: now };
    } catch (error) {
      const safeMessage = error instanceof Error && error.message.startsWith("fedapay_")
        ? error.message : "fedapay_api_connection_failed";
      await supabaseAdmin.from("payment_providers").update({
        api_status: "error", last_checked_at: now, last_error: safeMessage, updated_at: now,
      }).eq("id", "fedapay");
      await supabaseAdmin.from("payment_audit_logs").insert({
        actor_id: context.userId, action: "payment.provider.fedapay.connection_failed",
        entity_type: "payment_provider", entity_id: "fedapay",
        new_value: { error: safeMessage, checkedAt: now },
      });
      return { ok: false as const, error: safeMessage, checkedAt: now };
    }
  });


/** Superadmin-only, read-only KKiaPay API credential check. It never creates a charge. */
export const verifyKkiapayConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({}).parse(d))
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date().toISOString();
    try {
      const { data: provider } = await supabaseAdmin.from("payment_providers")
        .select("environment").eq("id", "kkiapay").maybeSingle();
      const configuredEnvironment = process.env["KKIAPAY_ENV"] === "live" ? "live" : "test";
      if (!provider || provider.environment !== configuredEnvironment) throw new Error("kkiapay_environment_mismatch");
      const { verifyKkiapayCredentials } = await import("@/lib/kkiapay.server");
      const result = await verifyKkiapayCredentials();
      const { error } = await supabaseAdmin.from("payment_providers").update({
        api_status: "connected", last_checked_at: now, last_error: null,
        webhook_url: "https://eloogo.app/api/webhooks/kkiapay", updated_at: now,
      }).eq("id", "kkiapay");
      if (error) throw new Error("kkiapay_status_persist_failed");
      await supabaseAdmin.from("payment_audit_logs").insert({
        actor_id: context.userId, action: "payment.provider.kkiapay.connection_verified",
        entity_type: "payment_provider", entity_id: "kkiapay",
        new_value: { httpStatus: result.httpStatus, environment: configuredEnvironment, checkedAt: now },
      });
      return { ok: true as const, httpStatus: result.httpStatus, environment: configuredEnvironment };
    } catch (error) {
      const safeMessage = error instanceof Error && error.message.startsWith("kkiapay_")
        ? error.message : "kkiapay_api_connection_failed";
      await supabaseAdmin.from("payment_providers").update({
        api_status: "error", last_checked_at: now, last_error: safeMessage, updated_at: now,
      }).eq("id", "kkiapay");
      await supabaseAdmin.from("payment_audit_logs").insert({
        actor_id: context.userId, action: "payment.provider.kkiapay.connection_failed",
        entity_type: "payment_provider", entity_id: "kkiapay",
        new_value: { error: safeMessage, checkedAt: now },
      });
      throw new Error(safeMessage);
    }
  });


/** Explicit superadmin confirmation after KKiaPay has approved the live merchant account. */
export const confirmKkiapayMerchantAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({}).parse(d))
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: provider, error: lookupError } = await supabaseAdmin.from("payment_providers")
      .select("enabled,environment,api_status,account_status").eq("id", "kkiapay").maybeSingle();
    if (lookupError || !provider) throw new Error("kkiapay_provider_not_found");
    if (provider.environment !== "live" || provider.api_status !== "connected"
      || provider.account_status !== "pending_verification" || !process.env["KKIAPAY_WEBHOOK_SECRET"]) {
      throw new Error("kkiapay_live_account_not_ready_for_confirmation");
    }
    const now = new Date().toISOString();
    const { error } = await supabaseAdmin.from("payment_providers").update({
      account_status: "active", updated_at: now,
    }).eq("id", "kkiapay").eq("api_status", "connected").eq("account_status", "pending_verification");
    if (error) throw new Error("kkiapay_account_confirmation_failed");
    await supabaseAdmin.from("payment_audit_logs").insert({
      actor_id: context.userId, action: "payment.provider.kkiapay.merchant_account_confirmed",
      entity_type: "payment_provider", entity_id: "kkiapay",
      new_value: { environment: "live", account_status: "active", enabled: false, confirmedAt: now },
    });
    return { ok: true as const };
  });

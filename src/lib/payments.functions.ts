import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizePaymentCountry } from "@/lib/payment-routing";
import { trustedAppOrigin } from "@/lib/trusted-origin.server";
import { isFedaPayLiveConfiguration, resolveFedaPayBase } from "@/lib/fedapay-environment";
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
        api_status: isQosPayLiveEnabled() ? "connected" : "needs_live_credentials", last_checked_at: now,
        last_error: isQosPayLiveEnabled() ? null : "QOSPAY_LIVE_CREDENTIALS_NOT_CONFIRMED", updated_at: now,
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
      return { ok: true as const, liveCollectionEnabled: isQosPayLiveEnabled(), operatorCount: operators.length, methods: Array.from(methods), checkedAt: now };
    } catch (error) {
      const qosError = error && typeof error === "object" ? error as { message?: unknown; httpStatus?: unknown; responseCode?: unknown } : null;
      const message = typeof qosError?.message === "string" ? qosError.message : "";
      const status = Number(qosError?.httpStatus);
      const code = typeof qosError?.responseCode === "string" && /^[A-Za-z0-9_-]{1,24}$/.test(qosError.responseCode)
        ? qosError.responseCode : "";
      const safeMessage = message.startsWith("QOSPAY_") && message !== "QOSPAY_AUTH_REJECTED" && message !== "QOSPAY_API_REJECTED"
        ? message
        : message.startsWith("QOSPAY_AUTH_")
          ? `QOSPAY_AUTH_HTTP_${Number.isInteger(status) && status > 0 ? status : "UNKNOWN"}_CODE_${code || "UNKNOWN"}`
          : message.startsWith("QOSPAY_API_")
            ? `QOSPAY_API_HTTP_${Number.isInteger(status) && status > 0 ? status : "UNKNOWN"}_CODE_${code || "UNKNOWN"}`
            : "QOSPAY_API_CONNECTION_FAILED";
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

/** Resolve eligible ElooGo platform payment providers from the tenant country, currency, route, API state and confirmed settlement coverage. */
export const getPlatformPaymentOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    tenantId: z.string().uuid(),
    purpose: z.enum(["eloogo_subscription", "eloogo_live_credits", "eloogo_domain"]),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const permission = data.purpose === "eloogo_domain" ? "settings.manage" : "billing.manage";
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: permission });
    if (!allowed) throw new Error("forbidden");
    const { data: tenant } = await context.supabase.from("tenants").select("country").eq("id", data.tenantId).maybeSingle();
    const payerCountry = normalizePaymentCountry(String(tenant?.country ?? ""));
    if (!/^[A-Z]{2}$/.test(payerCountry)) return { payerCountry: null, currency: null, providers: [] as Array<{ id: "fedapay" | "qospay"; methods: string[] }> };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: country } = await supabaseAdmin.from("payment_country_catalog")
      .select("country_name,currency,active").eq("country_code", payerCountry).maybeSingle();
    const currency = String(country?.currency ?? "").toUpperCase();
    if (!country?.active || !currency) return { payerCountry, currency: null, providers: [] as Array<{ id: "fedapay" | "qospay"; methods: string[] }> };

    const [routeResult, providerResult, methodResult, capabilityResult, countryResult] = await Promise.all([
      supabaseAdmin.from("payment_routing_rules").select("provider_order")
        .eq("merchant_country", "BJ").eq("payer_country", payerCountry).eq("purpose", data.purpose).eq("enabled", true).maybeSingle(),
      supabaseAdmin.from("payment_providers").select("id,enabled,environment,account_status,api_status,maintenance")
        .in("id", ["fedapay", "qospay"]),
      supabaseAdmin.from("provider_payment_methods").select("provider_id,method_id,currency,coverage_status,enabled")
        .eq("country_code", payerCountry).eq("currency", currency).eq("enabled", true).eq("coverage_status", "merchant_confirmed"),
      supabaseAdmin.from("payment_provider_country_capabilities").select("provider_id,capability_type,coverage_status,enabled")
        .eq("country_code", payerCountry).eq("capability_type", "payer_collection").eq("enabled", true).eq("coverage_status", "merchant_confirmed"),
      supabaseAdmin.from("payment_countries").select("provider_id,coverage_status,settlement_status,enabled")
        .eq("merchant_country", "BJ").eq("payer_country", payerCountry).eq("currency", currency)
        .eq("enabled", true).eq("coverage_status", "merchant_confirmed").eq("settlement_status", "confirmed"),
    ]);
    const order = Array.isArray(routeResult.data?.provider_order) ? routeResult.data.provider_order.map(String) : [];
    const providers = providerResult.data ?? [];
    const methods = methodResult.data ?? [];
    const capabilities = capabilityResult.data ?? [];
    const countryCoverage = countryResult.data ?? [];
    const eligible = order.flatMap((rawId) => {
      if (rawId !== "fedapay" && rawId !== "qospay") return [];
      const id = rawId as "fedapay" | "qospay";
      const provider = providers.find((item) => item.id === id);
      // ElooGo's own Benin sales use its already configured FedaPay merchant account.
      // Do not let the separate API-health flag or merchant-business settlement matrix
      // hide this platform checkout; the actual transaction request remains authoritative.
      const platformBeninFedaPay = id === "fedapay" && payerCountry === "BJ";
      const apiReady = Boolean(provider?.enabled && provider.environment === "live" && provider.account_status === "active"
        && (platformBeninFedaPay || provider.api_status === "connected") && !provider.maintenance);
      const credentialsReady = id === "fedapay"
        ? currency === "XOF" && Boolean(process.env["FEDAPAY_SECRET_KEY"]?.trim() && process.env["FEDAPAY_WEBHOOK_SECRET"]?.trim()
          && isFedaPayLiveConfiguration(process.env["FEDAPAY_ENV"], process.env["FEDAPAY_SECRET_KEY"] ?? ""))
        : payerCountry === "BJ" && isQosPayLiveEnabled() && Boolean(process.env["QOSPAY_CLIENT_KEY"] && process.env["QOSPAY_CLIENT_SECRET"]);
      const confirmedMethods = methods.filter((item) => item.provider_id === id).map((item) => String(item.method_id));
      const coverageReady = platformBeninFedaPay || (confirmedMethods.length > 0
        && capabilities.some((item) => item.provider_id === id)
        && countryCoverage.some((item) => item.provider_id === id));
      return apiReady && credentialsReady && coverageReady ? [{ id, methods: confirmedMethods }] : [];
    });
    return { payerCountry, countryName: country.country_name ?? payerCountry, currency, providers: eligible };
  });

export const paymentsConfigured = createServerFn({ method: "GET" }).handler(async () => {
  const { visibleMethods } = await import("./payment-visibility.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const visible = await visibleMethods();
  const { data: providers } = await supabaseAdmin.from("payment_providers")
    .select("id,enabled,environment,account_status,api_status,maintenance")
    .in("id", ["fedapay", "kkiapay", "qospay"]);
  const { data: beninMethods } = await supabaseAdmin.from("provider_payment_methods")
    .select("provider_id,method_id,currency,coverage_status,enabled")
    .eq("country_code", "BJ").eq("currency", "XOF").eq("enabled", true).eq("coverage_status", "merchant_confirmed");
  const { data: beninCapabilities } = await supabaseAdmin.from("payment_provider_country_capabilities")
    .select("provider_id,coverage_status,enabled").eq("country_code", "BJ").eq("capability_type", "payer_collection")
    .eq("enabled", true).eq("coverage_status", "merchant_confirmed");
  const { data: beninCountries } = await supabaseAdmin.from("payment_countries")
    .select("provider_id,coverage_status,settlement_status,enabled").eq("merchant_country", "BJ").eq("payer_country", "BJ")
    .eq("currency", "XOF").eq("enabled", true).eq("coverage_status", "merchant_confirmed").eq("settlement_status", "confirmed");
  const hasConfirmedBeninMethod = (id: string) => Boolean(beninMethods?.some((item) => item.provider_id === id
    && ["mtn_momo", "moov_money", "celtiis_cash"].includes(String(item.method_id))));
  const hasConfirmedBeninCoverage = (id: string) => hasConfirmedBeninMethod(id)
    && Boolean(beninCapabilities?.some((item) => item.provider_id === id))
    && Boolean(beninCountries?.some((item) => item.provider_id === id));
  const providerReady = (id: string, requireRecentApiCheck = true) => {
    const provider = providers?.find((item) => item.id === id);
    return Boolean(provider?.enabled && provider.environment === "live"
      && provider.account_status === "active"
      && (!requireRecentApiCheck || provider.api_status === "connected")
      && !provider.maintenance);
  };
  return {
    fedapay: Boolean(process.env["FEDAPAY_SECRET_KEY"]?.trim() && process.env["FEDAPAY_WEBHOOK_SECRET"]?.trim()
      && isFedaPayLiveConfiguration(process.env["FEDAPAY_ENV"], process.env["FEDAPAY_SECRET_KEY"] ?? "")) && providerReady("fedapay") && hasConfirmedBeninCoverage("fedapay") && visible.mobile_money,
    qospay: isQosPayLiveEnabled() && Boolean(process.env["QOSPAY_CLIENT_KEY"] && process.env["QOSPAY_CLIENT_SECRET"]) && providerReady("qospay") && hasConfirmedBeninCoverage("qospay") && visible.mobile_money,
    kkiapay: Boolean(process.env["KKIAPAY_PUBLIC_KEY"] && process.env["KKIAPAY_PRIVATE_KEY"] && process.env["KKIAPAY_SECRET"] && process.env["KKIAPAY_WEBHOOK_SECRET"] && process.env["KKIAPAY_ENV"] === "live") && providerReady("kkiapay"),
    visible,
  };
});

/**
 * One-period subscription payment through FedaPay when it is the selected eligible provider.
 * Amount comes from plan_prices (server-side), never from the browser. Reports not_configured without keys.
 */
export const createFedaPaySubscriptionCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), plan: z.enum(["pro", "business"]), cycle: z.enum(["monthly", "yearly"]), region: z.enum(["africa", "europe", "north_america", "world"]), provider: z.enum(["fedapay"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "billing.manage" });
    if (!allowed) throw new Error("forbidden");
    const { data: tenantInfo } = await context.supabase.from("tenants").select("slug,country").eq("id", data.tenantId).maybeSingle();
    if (!tenantInfo?.slug) throw new Error("forbidden");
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
    if (!vis.mobile_money) return { status: "not_configured" as const };
    if (data.provider === "fedapay") {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: provider } = await supabaseAdmin.from("payment_providers")
        .select("enabled,environment,account_status,api_status,maintenance").eq("id", "fedapay").maybeSingle();
      if (!provider?.enabled || provider.environment !== "live" || !isFedaPayLiveConfiguration(process.env["FEDAPAY_ENV"], process.env["FEDAPAY_SECRET_KEY"] ?? "") || provider.account_status !== "active"
        || provider.maintenance) return { status: "not_configured" as const };
    }
    if (data.provider === "fedapay" && !process.env["FEDAPAY_WEBHOOK_SECRET"]) return { status: "not_configured" as const };
    const key = process.env["FEDAPAY_SECRET_KEY"]?.trim();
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
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: qosProvider } = await supabaseAdmin.from("payment_providers")
      .select("enabled,environment,account_status,api_status,maintenance").eq("id", "qospay").maybeSingle();
    if (!qosProvider?.enabled || qosProvider.environment !== "live" || qosProvider.account_status !== "active"
      || qosProvider.api_status !== "connected" || qosProvider.maintenance) throw new Error("payment_provider_not_ready");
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

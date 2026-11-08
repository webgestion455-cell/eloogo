import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizePaymentCountry } from "@/lib/payment-routing";
import { trustedAppOrigin } from "@/lib/trusted-origin.server";
import { resolveFedaPayBase } from "@/lib/fedapay-environment";
import { resolveFedaPayCustomerPhone } from "@/lib/fedapay-customer";
import { createQosPayTransactionReference, getQosPayTransactionStatus, normalizeQosPayTransactionStatus, normalizeQosPayMsisdn, listQosPayOperators, qosPayCollectionGroups, requestQosPayCollection, resolveQosPayCollectionOperator } from "@/lib/qospay.server";

const host = z.string().trim().toLowerCase().max(253).regex(/^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/, "Domaine invalide");
const TLDS = ["com", "app", "shop", "net", "org", "co", "io", "store"];

/** Search: live Cloudflare availability + real price × 1.35. Never from the browser. */
export const searchDomains = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ query: z.string().trim().toLowerCase().max(253) }).parse(d))
  .handler(async ({ data }) => {
    const { checkDomains, registrarConfigured } = await import("./registrar.server");
    if (!registrarConfigured()) return { status: "not_configured" as const, results: [] };
    const q = data.query.replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
    const exact = host.safeParse(q).success ? q : null;
    const base = (exact ? exact.split(".")[0] : q).replace(/[^a-z0-9-]/g, "").replace(/^-+|-+$/g, "").slice(0, 63);
    if (!exact && base.length < 2) throw new Error("invalid_domain");
    const list = Array.from(new Set([...(exact ? [exact] : []), ...TLDS.map((t) => `${base}.${t}`)])).slice(0, 20);
    try { return { status: "ok" as const, results: await checkDomains(list) }; }
    catch (e) { return { status: "error" as const, results: [], message: (e as Error).message }; }
  });

/** Re-checks server-side, creates a pending order row, then a payment session. Registration happens only after payment confirmation. */
/** Live quote for the checkout page (re-checked again at payment). */
export const quoteDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), domain: host }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "settings.manage" });
    if (!ok) throw new Error("forbidden");
    const reg = await import("./registrar.server");
    if (!reg.registrarConfigured()) return { status: "not_configured" as const };
    const [q] = await reg.checkDomains([data.domain]);
    if (!q?.available || q.price == null) return { status: "unavailable" as const };
    return { status: "ok" as const, domain: q.domain, price: q.price, xofRate: reg.toXof(1) };
  });

/** Re-checks server-side, creates a pending order row, then a payment session. Registration happens only after payment confirmation. */
export const purchaseDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), domain: host, years: z.number().int().min(1).max(5).default(1), provider: z.enum(["stripe", "paypal", "fedapay", "qospay"]), operatorId: z.string().min(1).max(80).optional(), msisdn: z.string().min(8).max(20).optional(), idempotencyKey: z.string().uuid().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "settings.manage" });
    if (!ok) throw new Error("forbidden");
    const { data: tenantInfo } = await context.supabase.from("tenants").select("slug,country").eq("id", data.tenantId).maybeSingle();
    if (!tenantInfo?.slug) throw new Error("forbidden");
    const retryTo = `/app/${tenantInfo.slug}/domains_/checkout?domain=${encodeURIComponent(data.domain)}`;
    const { data: feats } = await context.supabase.rpc("tenant_features", { _tenant: data.tenantId });
    if (!(feats as Record<string, unknown> | null)?.["custom_domain"]) return { status: "plan_required" as const };
    const { visibleMethods } = await import("./payment-visibility.server");
    const vis = await visibleMethods();
    if (!(data.provider === "stripe" ? vis.card : data.provider === "paypal" ? vis.paypal : vis.mobile_money)) return { status: "provider_not_configured" as const };
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const isBenin = normalizePaymentCountry(String(tenantInfo.country ?? "")) === "BJ";
    const { data: fedapayProvider } = await db.from("payment_providers")
      .select("enabled,environment,account_status,api_status,maintenance").eq("id", "fedapay").maybeSingle();
    const fedapayReady = Boolean(fedapayProvider?.enabled && fedapayProvider.environment === "live" && process.env["FEDAPAY_ENV"] === "live"
      && fedapayProvider.account_status === "active" && fedapayProvider.api_status === "connected"
      && !fedapayProvider.maintenance);
    if (data.provider === "qospay" && !isBenin) throw new Error("invalid_payment_region");
    if (isBenin && data.provider === "fedapay") throw new Error("qospay_required_for_benin");
    const providerConfigured = data.provider === "stripe"
      ? Boolean(process.env["STRIPE_SECRET_KEY"] && process.env["STRIPE_WEBHOOK_SECRET"])
      : data.provider === "paypal"
        ? Boolean(process.env["PAYPAL_CLIENT_ID"] && process.env["PAYPAL_CLIENT_SECRET"])
        : data.provider === "qospay"
          ? Boolean(process.env["QOSPAY_CLIENT_KEY"] && process.env["QOSPAY_CLIENT_SECRET"])
          : Boolean(process.env["FEDAPAY_SECRET_KEY"] && process.env["FEDAPAY_WEBHOOK_SECRET"] && fedapayReady);
    if (!providerConfigured) return { status: "provider_not_configured" as const };
    if (data.provider === "qospay") {
      const { data: provider } = await (db as any).from("payment_providers").select("enabled,environment,account_status,api_status,maintenance").eq("id", "qospay").maybeSingle();
      if (!provider?.enabled || provider.environment !== "live" || provider.account_status !== "active" || provider.api_status !== "connected" || provider.maintenance) return { status: "provider_not_configured" as const };
      if (!data.operatorId || !data.msisdn || !data.idempotencyKey) throw new Error("qospay_details_required");
    }
    const reg = await import("./registrar.server");
    if (!reg.registrarConfigured()) return { status: "not_configured" as const };
    const [q] = await reg.checkDomains([data.domain]);
    if (!q?.available || q.price == null || q.cost == null) return { status: "unavailable" as const };
    const { data: existing } = await db.from("domains").select("id, tenant_id, status").eq("hostname", data.domain).maybeSingle();
    let id = existing?.id;
    if (existing && (existing.tenant_id !== data.tenantId || existing.status !== "awaiting_payment")) return { status: "unavailable" as const };
    const total = q.price * data.years;
    if (existing) await db.from("domains").update({ price: total, cost: q.cost * data.years, currency: "USD" }).eq("id", existing.id);
    else {
      const { data: row, error } = await db.from("domains").insert({ tenant_id: data.tenantId, hostname: data.domain, source: "purchased", status: "awaiting_payment", provider: "cloudflare", price: total, cost: q.cost * data.years, currency: "USD" }).select("id").single();
      if (error || !row) { console.error("domain order", error); return { status: "unavailable" as const }; }
      id = row.id;
    }
    const origin = trustedAppOrigin();
    const ref = `dom:${id}:${data.years}`;
    const label = `Domaine ${data.domain} (${data.years} an${data.years > 1 ? "s" : ""})`;
    const email = (context.claims as { email?: string } | undefined)?.email;
    const fail = (where: string, status: number, body: unknown) => { const b = body && typeof body === "object" ? body as Record<string, any> : {}; const message = String(b.message ?? b.errors?.[0]?.message ?? "unknown").slice(0, 160); console.error(`${where} [${status}]`, { providerMessage: message }); return { status: "provider_error" as const }; };

    if (data.provider === "qospay") {
      const amountXof = reg.toXof(total);
      if (!Number.isSafeInteger(amountXof) || amountXof <= 0) throw new Error("invalid_domain_amount");
      const groups = qosPayCollectionGroups(await listQosPayOperators(), "BJ");
      const operator = await resolveQosPayCollectionOperator("BJ", data.operatorId!);
      if (!operator || !groups.some((group) => group.operators.some((item) => item.operatorId === operator.operatorId))) throw new Error("invalid_payment_operator");
      let msisdn: string;
      try { msisdn = normalizeQosPayMsisdn(data.msisdn!, "BJ"); } catch { throw new Error("invalid_payment_phone"); }
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(msisdn));
      const msisdnFingerprint = Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
      const requestId = "qospay_domain_request_" + data.idempotencyKey;
      const { data: previous, error: previousError } = await db.from("payment_events").select("payload").eq("id", requestId).eq("type", "qospay.domain.request").maybeSingle();
      if (previousError) throw new Error("payment_intent_lookup_failed");
      if (previous?.payload) {
        const old = previous.payload as Record<string, unknown>;
        if (String(old.tenantId) !== data.tenantId || String(old.domainId) !== String(id) || Number(old.years) !== data.years || Number(old.amountXof) !== amountXof || String(old.operatorId) !== operator.operatorId || String(old.msisdnFingerprint) !== msisdnFingerprint) throw new Error("payment_idempotency_conflict");
        return { status: (old.status === "paid" ? "paid" : old.status === "failed" ? "failed" : old.status === "review_required" ? "review_required" : "pending") as "paid" | "failed" | "review_required" | "pending", transRef: String(old.transRef), amount_xof: amountXof };
      }
      const transRef = createQosPayTransactionReference();
      const intentPayload = { transRef, tenantId: data.tenantId, domainId: String(id), domain: data.domain, years: data.years, amountUsd: total, amountXof, currency: "XOF", operatorId: operator.operatorId, msisdnFingerprint, idempotencyKey: data.idempotencyKey, status: "pending", createdAt: new Date().toISOString() };
      const { error: requestError } = await db.from("payment_events").insert({ id: requestId, type: "qospay.domain.request", payload: intentPayload as never });
      if (requestError) {
        if (requestError.code === "23505") {
          const { data: raced } = await db.from("payment_events").select("payload").eq("id", requestId).eq("type", "qospay.domain.request").maybeSingle();
          const racedPayload = raced?.payload as Record<string, unknown> | undefined;
          if (racedPayload && String(racedPayload.tenantId) === data.tenantId && String(racedPayload.domainId) === String(id) && Number(racedPayload.years) === data.years && Number(racedPayload.amountXof) === amountXof && String(racedPayload.operatorId) === operator.operatorId && String(racedPayload.msisdnFingerprint) === msisdnFingerprint) return { status: "pending" as const, transRef: String(racedPayload.transRef), amount_xof: amountXof };
        }
        throw new Error("payment_intent_persistence_failed");
      }
      const { error: intentError } = await db.from("payment_events").insert({ id: "qospay_domain_intent_" + transRef, type: "qospay.domain.intent", payload: intentPayload as never });
      if (intentError) {
        await db.from("payment_events").update({ payload: { ...intentPayload, status: "failed" } as never }).eq("id", requestId);
        throw new Error("payment_intent_persistence_failed");
      }
      try {
        const result = await requestQosPayCollection({ amount: String(amountXof), transRef, msisdn, operatorId: operator.operatorId, countryCode: operator.countryCode, currencyCode: operator.currencyCode });
        if (String(result.code ?? "") !== "201") console.warn("QOSPAY domain collection returned non-201 acceptance code", { transRef, code: result.code ?? null });
      } catch (error) {
        console.error("QOSPAY domain collection outcome requires reconciliation", { transRef, errorName: error instanceof Error ? error.name : "unknown" });
        return { status: "pending" as const, transRef, amount_xof: amountXof, reconciliationRequired: true as const };
      }
      return { status: "pending" as const, transRef, amount_xof: amountXof };
    }
    if (data.provider === "stripe") {
      const key = process.env["STRIPE_SECRET_KEY"]; if (!key) return { status: "provider_not_configured" as const };
      const body = new URLSearchParams({ mode: "payment", "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": String(Math.round(total * 100)), "line_items[0][price_data][product_data][name]": label,
        client_reference_id: data.tenantId, "metadata[type]": "domain", "metadata[tenant_id]": data.tenantId, "metadata[domain_id]": String(id), "metadata[price_usd]": String(total), "metadata[years]": String(data.years),
        ...(email ? { customer_email: email } : {}),
        success_url: `${origin}/paiement/succes?session_id={CHECKOUT_SESSION_ID}&retry_to=${encodeURIComponent(retryTo)}`, cancel_url: `${origin}/paiement/annule?retry_to=${encodeURIComponent(retryTo)}` });
      const r = await fetch("https://api.stripe.com/v1/checkout/sessions", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": `${ref}-${total}-${Math.floor(Date.now() / 60000)}` }, body });
      const j = (await r.json().catch(() => ({}))) as { url?: string };
      if (!r.ok || !j.url) return fail("stripe domain", r.status, j);
      return { status: "redirect" as const, url: j.url };
    }
    if (data.provider === "paypal") {
      const cid = process.env["PAYPAL_CLIENT_ID"], secret = process.env["PAYPAL_CLIENT_SECRET"]; if (!cid || !secret) return { status: "provider_not_configured" as const };
      const base = process.env["PAYPAL_ENV"] === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
      const tr = await fetch(`${base}/v1/oauth2/token`, { method: "POST", headers: { Authorization: `Basic ${btoa(`${cid}:${secret}`)}`, "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" });
      const { access_token } = (await tr.json().catch(() => ({}))) as { access_token?: string };
      if (!access_token) return fail("paypal token", tr.status, {});
      const r = await fetch(`${base}/v2/checkout/orders`, { method: "POST", headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json", "PayPal-Request-Id": `${ref}:${Math.floor(Date.now() / 60000)}` },
        body: JSON.stringify({ intent: "CAPTURE", purchase_units: [{ custom_id: ref, description: label, amount: { currency_code: "USD", value: total.toFixed(2) } }], application_context: { return_url: `${origin}/api/public/paypal-return?retry_to=${encodeURIComponent(retryTo)}`, cancel_url: `${origin}/paiement/annule?retry_to=${encodeURIComponent(retryTo)}`, brand_name: "ElooGo" } }) });
      const j = (await r.json().catch(() => ({}))) as { links?: { rel: string; href: string }[] };
      const url = j.links?.find((l) => l.rel === "approve" || l.rel === "payer-action")?.href;
      if (!url) return fail("paypal order", r.status, j);
      return { status: "redirect" as const, url };
    }
    // FedaPay (Mobile Money: MTN MoMo, Moov, Orange, Wave…)
    const key = process.env["FEDAPAY_SECRET_KEY"]; if (!key) return { status: "provider_not_configured" as const };
    const base = resolveFedaPayBase(process.env["FEDAPAY_ENV"], key);
    const { data: tenantContact } = await context.supabase.from("tenants").select("phone,country").eq("id", data.tenantId).maybeSingle();
    const claimPhone = (context.claims as { phone?: string } | undefined)?.phone;
    const phoneNumber = resolveFedaPayCustomerPhone(tenantContact?.phone, tenantContact?.country, claimPhone);
    if (!email) throw new Error("payment_email_required");
    if (!phoneNumber) throw new Error("payment_phone_required");
    const h = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
    const r = await fetch(`${base}/v1/transactions`, { method: "POST", headers: h, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ description: label.slice(0, 100), items: 1, amount: reg.toXof(total), currency: { iso: "XOF" }, callback_url: `${origin}/api/public/fedapay-return?retry_to=${encodeURIComponent(retryTo)}`,
        customer: { email, firstname: "Client", lastname: "ElooGo", phone_number: phoneNumber },
        custom_metadata: { type: "domain", domain_id: String(id), tenant_id: data.tenantId, years: data.years, ref, price_usd: total } }) });
    const j = (await r.json().catch(() => ({}))) as Record<string, any>;
    const transaction = j["v1/transaction"] ?? j["transaction"] ?? j["data"]?.transaction ?? j["data"] ?? j;
    const tid = transaction?.id;
    if (!r.ok || !tid) return fail("fedapay transaction", r.status, j);
    const t = await fetch(`${base}/v1/transactions/${tid}/token`, { method: "POST", headers: h, signal: AbortSignal.timeout(15000) });
    const tj = (await t.json().catch(() => ({}))) as {
      url?: string;
      token?: string | { url?: string; token?: string };
      "v1/token"?: { url?: string; token?: string };
      data?: { url?: string; token?: { url?: string } };
    };
    const tokenObject = tj["v1/token"] ?? (typeof tj.token === "object" ? tj.token : undefined) ?? tj.data?.token;
    const tokenValue = typeof tj.token === "string" ? tj.token : tokenObject?.token;
    const url = tj.url ?? tokenObject?.url ?? tj.data?.url
      ?? (tokenValue ? `${base.replace("api", "process")}/${tokenValue}` : null);
    if (!t.ok || !url || !/^https:\/\//i.test(url)) return fail("fedapay token", t.status, { hasUrl: Boolean(url), hasToken: Boolean(tokenValue) });
    return { status: "redirect" as const, url };
  });

export const getQosPayDomainOperators = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "settings.manage" });
    if (!allowed) throw new Error("forbidden");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: tenant } = await context.supabase.from("tenants").select("country").eq("id", data.tenantId).maybeSingle();
    if (normalizePaymentCountry(String(tenant?.country ?? "")) !== "BJ") return { operators: [] };
    const { data: provider } = await (db as any).from("payment_providers").select("enabled,environment,account_status,api_status,maintenance").eq("id", "qospay").maybeSingle();
    if (!provider?.enabled || provider.environment !== "live" || provider.account_status !== "active" || provider.api_status !== "connected" || provider.maintenance) return { operators: [] };
    const groups = qosPayCollectionGroups(await listQosPayOperators(), "BJ");
    return { operators: groups.flatMap((group) => group.operators.map((operator) => ({ id: operator.operatorId, label: operator.description || operator.operatorId }))) };
  });

export const getPendingQosPayDomainPurchase = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), domain: host }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "settings.manage" });
    if (!allowed) throw new Error("forbidden");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await db.from("payment_events").select("payload").eq("type", "qospay.domain.intent")
      .contains("payload", { tenantId: data.tenantId, domain: data.domain }).order("created_at", { ascending: false }).limit(20);
    if (error) throw new Error("payment_intent_lookup_failed");
    for (const row of rows ?? []) {
      const payload = row.payload as Record<string, unknown>;
      const transRef = String(payload.transRef ?? ""), status = String(payload.status ?? "pending");
      if (/^ELG[0-9A-F]{15}$/i.test(transRef) && ["pending", "review_required"].includes(status)) return { transRef, status: status as "pending" | "review_required" };
    }
    return null;
  });

export const checkQosPayDomainStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), domain: host, transRef: z.string().regex(/^ELG[0-9A-F]{15}$/i) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: allowed } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "settings.manage" });
    if (!allowed) throw new Error("forbidden");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: intent, error } = await db.from("payment_events").select("payload").eq("id", "qospay_domain_intent_" + data.transRef).eq("type", "qospay.domain.intent").maybeSingle();
    if (error || !intent?.payload) throw new Error("payment_intent_not_found");
    const payload = intent.payload as Record<string, unknown>;
    if (String(payload.tenantId) !== data.tenantId || String(payload.domain) !== data.domain) throw new Error("forbidden");
    if (payload.status === "paid") return { status: "paid" as const };
    const status = await getQosPayTransactionStatus(data.transRef);
    if (status.transRef && String(status.transRef) !== data.transRef) throw new Error("payment_reference_mismatch");
    const normalized = normalizeQosPayTransactionStatus(status), now = new Date().toISOString();
    const persist = async (state: string, extra: Record<string, unknown> = {}) => {
      const next = { ...payload, ...extra, status: state, lastCheckedAt: now };
      await db.from("payment_events").update({ payload: next as never }).eq("id", "qospay_domain_intent_" + data.transRef);
      if (typeof payload.idempotencyKey === "string") await db.from("payment_events").update({ payload: next as never }).eq("id", "qospay_domain_request_" + payload.idempotencyKey);
    };
    if (normalized === "PENDING") return { status: "pending" as const };
    if (normalized === "FAILED") { await persist("failed"); return { status: "failed" as const }; }
    if (normalized !== "SUCCESSFUL") { await persist("review_required"); return { status: "review_required" as const }; }
    const actual = Number(status.requestedAmount ?? status.amount);
    if (String(payload.currency).toUpperCase() !== "XOF" || String(status.currencyCode ?? "").toUpperCase() !== "XOF" || !Number.isSafeInteger(actual) || actual !== Number(payload.amountXof)) {
      await persist("review_required", { mismatch: true }); return { status: "review_required" as const };
    }
    const { activatePaidPeriod } = await import("@/lib/activate-plan.server");
    const activated = await activatePaidPeriod({ eventId: "qospay_" + data.transRef, provider: "qospay",
      ref: "dom:" + String(payload.domainId) + ":" + String(payload.years), amount: actual, currency: "XOF",
      payload: { transRef: data.transRef, status: normalized, providerReference: status.providerReference ?? null } });
    if (!activated) { await persist("review_required", { fulfillmentPending: true }); return { status: "review_required" as const }; }
    await persist("paid");
    return { status: "paid" as const };
  });

export const verifyDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: dom } = await context.supabase.from("domains").select("id, hostname, verify_token, tenant_id, status").eq("id", data.id).single();
    if (!dom) throw new Error("forbidden");
    if (["awaiting_payment", "registering", "failed_refund"].includes(dom.status)) return { status: dom.status, txtOk: false, aOk: false };
    const q = async (name: string, type: string) => {
      const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, { headers: { Accept: "application/dns-json" } });
      const j = (await r.json()) as { Answer?: { data: string }[] };
      return (j.Answer ?? []).map((a) => a.data.replace(/"/g, "").replace(/\.$/, "").toLowerCase());
    };
    const target = (process.env["DOMAIN_TARGET"] ?? "eloogo.app").toLowerCase();
    const ips = (process.env["DOMAIN_TARGET_IPS"] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const [txt, a, cname, targetA] = await Promise.all([q(`_eloogo.${dom.hostname}`, "TXT"), q(dom.hostname, "A"), q(`www.${dom.hostname}`, "CNAME"), q(target, "A")]);
    const txtOk = txt.some((t) => t.includes(dom.verify_token));
    const allowed = new Set([...ips, ...targetA]);
    const aOk = cname.includes(target) || a.some((x) => allowed.has(x));
    const status = txtOk && aOk ? "active" : txtOk ? "pending_a_record" : "pending_dns";
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("domains").update({ status }).eq("id", dom.id);
    return { status, txtOk, aOk };
  });

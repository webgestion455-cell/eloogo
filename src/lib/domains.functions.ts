import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { trustedAppOrigin } from "@/lib/trusted-origin.server";
import { resolveFedaPayBase } from "@/lib/fedapay-environment";
import { resolveFedaPayCustomerPhone, resolveFedaPayPhone } from "@/lib/fedapay-customer";
import { getQosPayContinuationUrl, getQosPayFailureMessage, requestQosPayCollection, resolveQosPayCollectionOperator } from "@/lib/qospay.server";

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
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), domain: host, years: z.number().int().min(1).max(5).default(1), provider: z.enum(["stripe", "paypal", "fedapay", "qospay"]), qosOperatorId: z.string().trim().min(1).max(80).optional(), qosPhone: z.string().trim().min(8).max(20).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "settings.manage" });
    if (!ok) throw new Error("forbidden");
    if (data.provider === "fedapay") return { status: "provider_not_configured" as const };
    const { data: tenantInfo } = await context.supabase.from("tenants").select("slug").eq("id", data.tenantId).maybeSingle();
    if (!tenantInfo?.slug) throw new Error("forbidden");
    const retryTo = `/app/${tenantInfo.slug}/domains_/checkout?domain=${encodeURIComponent(data.domain)}`;
    const { data: feats } = await context.supabase.rpc("tenant_features", { _tenant: data.tenantId });
    if (!(feats as Record<string, unknown> | null)?.["custom_domain"]) return { status: "plan_required" as const };
    const { visibleMethods } = await import("./payment-visibility.server");
    const vis = await visibleMethods();
    if (!(data.provider === "stripe" ? vis.card : data.provider === "paypal" ? vis.paypal : vis.mobile_money)) return { status: "provider_not_configured" as const };
    const providerConfigured = data.provider === "stripe"
      ? Boolean(process.env["STRIPE_SECRET_KEY"] && process.env["STRIPE_WEBHOOK_SECRET"])
      : data.provider === "paypal"
        ? Boolean(process.env["PAYPAL_CLIENT_ID"] && process.env["PAYPAL_CLIENT_SECRET"])
        : data.provider === "qospay"
          ? Boolean(process.env["QOSPAY_CLIENT_KEY"] && process.env["QOSPAY_CLIENT_SECRET"])
          : Boolean(process.env["FEDAPAY_SECRET_KEY"] && process.env["FEDAPAY_WEBHOOK_SECRET"]);
    if (!providerConfigured) return { status: "provider_not_configured" as const };
    const reg = await import("./registrar.server");
    if (!reg.registrarConfigured()) return { status: "not_configured" as const };
    const [q] = await reg.checkDomains([data.domain]);
    if (!q?.available || q.price == null || q.cost == null) return { status: "unavailable" as const };
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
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
    if (data.provider === "qospay") {
      if (!process.env["QOSPAY_CLIENT_KEY"] || !process.env["QOSPAY_CLIENT_SECRET"]) return { status: "provider_not_configured" as const };
      const { data: tenantContact } = await context.supabase.from("tenants").select("phone,country").eq("id", data.tenantId).maybeSingle();
      const phone = data.qosPhone ? resolveFedaPayPhone(data.qosPhone, tenantContact?.country) : resolveFedaPayCustomerPhone(tenantContact?.phone, tenantContact?.country, (context.claims as { phone?: string } | undefined)?.phone);
      if (!phone) throw new Error("payment_phone_required");
      const route = await resolveQosPayCollectionOperator(tenantContact?.country, data.qosOperatorId);
      if (!route) throw new Error("qospay_operator_unavailable");
      const transRef = "ELOOGO_DOMAIN_" + id + "_" + data.years + "_" + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
      try {
        const collection = await requestQosPayCollection({
          amount: String(Math.round(reg.toXof(total))),
          transRef,
          msisdn: phone.number.replace(/\D/g, ""),
          operatorId: route.operatorId,
          countryCode: route.countryCode,
          currencyCode: route.currencyCode,
          firstName: "Client",
          lastName: "ElooGo",
          customerEmail: email ?? undefined,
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
        // A transport/provider error may have an unknown outcome. Preserve the
        // original reference for status reconciliation instead of retrying.
        console.error("QOSPAY domain collection outcome requires reconciliation", {
          transRef,
          errorName: error instanceof Error ? error.name : "unknown",
          httpStatus: error && typeof error === "object" && "httpStatus" in error ? error.httpStatus : undefined,
        });
        return { status: "pending" as const, reference: transRef, message: "Demande transmise. Vérification du statut en cours." };
      }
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

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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
export const purchaseDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), domain: host, provider: z.enum(["stripe", "paypal", "fedapay"]), origin: z.string().url() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "settings.manage" });
    if (!ok) throw new Error("forbidden");
    const { data: feats } = await context.supabase.rpc("tenant_features", { _tenant: data.tenantId });
    if (!(feats as Record<string, unknown> | null)?.["custom_domain"]) return { status: "plan_required" as const };
    const reg = await import("./registrar.server");
    if (!reg.registrarConfigured()) return { status: "not_configured" as const };
    const [q] = await reg.checkDomains([data.domain]);
    if (!q?.available || q.price == null || q.cost == null) return { status: "unavailable" as const };
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    // Reuse an unpaid order of the same tenant, otherwise create one.
    const { data: existing } = await db.from("domains").select("id, tenant_id, status").eq("hostname", data.domain).maybeSingle();
    let id = existing?.id;
    if (existing && (existing.tenant_id !== data.tenantId || existing.status !== "awaiting_payment")) return { status: "unavailable" as const };
    if (existing) await db.from("domains").update({ price: q.price, cost: q.cost, currency: "USD" }).eq("id", existing.id);
    else {
      const { data: row, error } = await db.from("domains").insert({ tenant_id: data.tenantId, hostname: data.domain, source: "purchased", status: "awaiting_payment", provider: "cloudflare", price: q.price, cost: q.cost, currency: "USD" }).select("id").single();
      if (error || !row) { console.error("domain order", error); return { status: "unavailable" as const }; }
      id = row.id;
    }
    const { visibleMethods } = await import("./payment-visibility.server");
    const vis = await visibleMethods();
    if (!(data.provider === "stripe" ? vis.card : data.provider === "paypal" ? vis.paypal : vis.mobile_money)) return { status: "provider_not_configured" as const };
    const origin = new URL(data.origin).origin;
    const ref = `dom:${id}`;
    const label = `Domaine ${data.domain} (1 an)`;
    if (data.provider === "stripe") {
      const key = process.env["STRIPE_SECRET_KEY"]; if (!key) return { status: "provider_not_configured" as const };
      const body = new URLSearchParams({ mode: "payment", "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": String(q.price * 100), "line_items[0][price_data][product_data][name]": label,
        client_reference_id: data.tenantId, "metadata[domain_id]": String(id), "metadata[price_usd]": String(q.price),
        success_url: `${origin}/paiement/succes?session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${origin}/paiement/annule` });
      const r = await fetch("https://api.stripe.com/v1/checkout/sessions", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": `${ref}-${q.price}-${Math.floor(Date.now() / 60000)}` }, body });
      const j = (await r.json()) as { url?: string; error?: { message: string } };
      if (!r.ok || !j.url) { console.error("stripe domain", j.error?.message); throw new Error("payment_provider_error"); }
      return { status: "redirect" as const, url: j.url };
    }
    if (data.provider === "paypal") {
      const cid = process.env["PAYPAL_CLIENT_ID"], secret = process.env["PAYPAL_CLIENT_SECRET"]; if (!cid || !secret) return { status: "provider_not_configured" as const };
      const base = process.env["PAYPAL_ENV"] === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
      const { access_token } = (await (await fetch(`${base}/v1/oauth2/token`, { method: "POST", headers: { Authorization: `Basic ${btoa(`${cid}:${secret}`)}`, "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" })).json()) as { access_token?: string };
      if (!access_token) throw new Error("payment_provider_error");
      const r = await fetch(`${base}/v2/checkout/orders`, { method: "POST", headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json", "PayPal-Request-Id": `${ref}:${Math.floor(Date.now() / 60000)}` },
        body: JSON.stringify({ intent: "CAPTURE", purchase_units: [{ custom_id: ref, description: label, amount: { currency_code: "USD", value: q.price.toFixed(2) } }], application_context: { return_url: `${origin}/api/public/paypal-return`, cancel_url: `${origin}/paiement/annule`, brand_name: "ElooGo" } }) });
      const url = ((await r.json()) as { links?: { rel: string; href: string }[] }).links?.find((l) => l.rel === "approve")?.href;
      if (!url) throw new Error("payment_provider_error");
      return { status: "redirect" as const, url };
    }
    const key = process.env["FEDAPAY_SECRET_KEY"]; if (!key) return { status: "provider_not_configured" as const };
    const base = process.env["FEDAPAY_ENV"] === "live" ? "https://api.fedapay.com" : "https://sandbox-api.fedapay.com";
        const key = process.env["FEDAPAY_SECRET_KEY"]; 
    if (!key) return { status: "provider_not_configured" as const };
    const base = process.env["FEDAPAY_ENV"] === "live" ? "https://api.fedapay.com" : "https://sandbox-api.fedapay.com";
    
    // Récupération de l'email de l'utilisateur connecté
    const userEmail = (context.claims as any)?.email || "client@eloogo.app";
    const userName = (context.claims as any)?.user_metadata?.first_name || "Client";

    const r = await fetch(`${base}/v1/transactions`, { 
      method: "POST", 
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ 
        description: label, 
        amount: reg.toXof(q.price), 
        currency: { iso: "XOF" }, 
        callback_url: `${origin}/paiement/attente`, 
        customer: {
          email: userEmail,
          firstname: userName,
          lastname: "ElooGo",
        },
        custom_metadata: { ref, price_usd: q.price } 
      }) 
    });

    const resJson = (await r.json().catch(() => ({}))) as any;
    const tid = resJson?.["v1/transaction"]?.id;
    if (!tid) {
      console.error("FedaPay error details:", resJson);
      throw new Error(resJson?.message || "payment_provider_error");
    }

    const t = await fetch(`${base}/v1/transactions/${tid}/token`, { 
      method: "POST", 
      headers: { Authorization: `Bearer ${key}` } 
    });
    const tj = (await t.json().catch(() => ({}))) as { url?: string };
    if (!tj.url) throw new Error("payment_provider_error");
    return { status: "redirect" as const, url: tj.url };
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

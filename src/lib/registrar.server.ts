// Cloudflare Registrar (server-only). Token/account never leave the server.
export const MARGIN = 1.35;
const USD_XOF = 610; // conversion prudente pour Mobile Money (arrondi au-dessus)

function creds() {
  const token = process.env["CLOUDFLARE_API_TOKEN"], account = process.env["CLOUDFLARE_ACCOUNT_ID"];
  if (!token || !account || !/^[a-f0-9]{32}$/i.test(account)) return null;
  return { token, account };
}
export const registrarConfigured = () => Boolean(creds());

async function cf(path: string, body: unknown) {
  const c = creds();
  if (!c) throw new Error("not_configured");
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${c.account}/registrar/${path}`, {
    method: "POST", headers: { Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const j = (await r.json().catch(() => ({}))) as { success?: boolean; errors?: { message: string }[]; result?: any };
  if (!r.ok || j.success === false) {
    console.error(`Cloudflare registrar ${path} [${r.status}]`, JSON.stringify(j.errors ?? j));
    throw new Error(r.status === 403 ? "cf_forbidden" : j.errors?.[0]?.message ?? `cf_${r.status}`);
  }
  return j.result;
}

export type Quote = { domain: string; available: boolean | null; premium: boolean; cost: number | null; price: number | null; currency: "USD" };
/** Cached discovery search. The authoritative domain-check endpoint is still used before checkout/registration. */
export async function searchDomainSuggestions(query: string): Promise<Quote[]> {
  const c = creds();
  if (!c) throw new Error("not_configured");
  const url = new URL(`https://api.cloudflare.com/client/v4/accounts/${c.account}/registrar/domain-search`);
  url.searchParams.set("q", query);
  const r = await fetch(url, { method: "GET", headers: { Authorization: `Bearer ${c.token}`, Accept: "application/json" } });
  const j = (await r.json().catch(() => ({}))) as { success?: boolean; errors?: { message: string }[]; result?: { domains?: any[] } };
  if (!r.ok || j.success === false) {
    console.error(`Cloudflare registrar domain-search [${r.status}]`, JSON.stringify(j.errors ?? j));
    throw new Error(r.status === 403 ? "cf_forbidden" : j.errors?.[0]?.message ?? `cf_${r.status}`);
  }
  return (j.result?.domains ?? []).map((it) => {
    const cost = num(it.pricing?.registration_cost ?? it.registration_cost ?? it.price);
    const premium = it.tier === "premium" || it.reason === "domain_premium";
    return {
      domain: String(it.name ?? it.domain ?? "").toLowerCase(),
      available: typeof it.registrable === "boolean" ? it.registrable : null,
      premium,
      cost,
      price: cost == null ? null : Math.ceil(cost * MARGIN),
      currency: "USD" as const,
    };
  }).filter((it) => it.domain);
}


const num = (v: unknown) => (v == null || v === "" || isNaN(Number(v)) ? null : Number(v));

/** Live availability + real Cloudflare cost; sale price = cost × 1.35 rounded up. */
export async function checkDomains(domains: string[]): Promise<Quote[]> {
  const res = await cf("domain-check", { domains });
  const list: any[] = Array.isArray(res) ? res : res?.domains ?? res?.results ?? [];
  return domains.map((d) => {
    const it = list.find((x) => String(x?.name ?? x?.domain ?? "").toLowerCase() === d) ?? {};
    const cost = num(it.pricing?.registration_cost ?? it.registration_cost ?? it.price ?? it.pricing?.registration?.price);
    
    // Cloudflare utilise tier: "premium" ou reason: "domain_premium"
    const premium = Boolean(
      it.premium || it.is_premium || it.tier === "premium" || it.reason === "domain_premium"
    );

    // Cloudflare renvoie "registrable: true | false" (et non "available")
    const registrable = typeof it.registrable === "boolean"
      ? it.registrable
      : (typeof it.available === "boolean" ? it.available : null);

    const available = registrable === true && !premium
      ? true
      : (registrable === false ? false : null);

    return {
      domain: d,
      available,
      premium,
      cost,
      price: cost == null ? null : Math.ceil(cost * MARGIN),
      currency: "USD",
    };
  });
}

export async function registerDomain(domain: string, years = 1) {
  return (await cf("registrations", { domain_name: domain, name: domain, years, auto_renew: true })) as Record<string, any>;
}

export const toXof = (usd: number) => Math.ceil((usd * USD_XOF) / 100) * 100;

/** Compares the actual captured amount in the provider's currency to the live server-side quote. */
export function isDomainPaymentSufficient(expectedUsdPerYear: number, years: number, paidAmount: number | null, currency: "USD" | "XOF"): boolean {
  if (!Number.isFinite(expectedUsdPerYear) || expectedUsdPerYear <= 0 || !Number.isInteger(years) || years < 1 || years > 5) return false;
  if (paidAmount == null || !Number.isFinite(paidAmount) || paidAmount <= 0) return false;
  const expectedUsd = expectedUsdPerYear * years;
  return currency === "USD" ? paidAmount + 0.01 >= expectedUsd : paidAmount >= toXof(expectedUsd);
}

/** Called once a payment for a domain order is confirmed. Idempotent via payment_ref + status. */
export async function fulfillDomainOrder(opts: { domainId: string; paymentRef: string; paidAmount: number | null; currency: "USD" | "XOF"; years?: number }) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const { data: row } = await db.from("domains").select("*").eq("id", opts.domainId).maybeSingle();
  if (!row || row.status !== "awaiting_payment") return false;
  const { error: lock } = await db.from("domains").update({ status: "registering", payment_ref: opts.paymentRef }).eq("id", row.id).eq("status", "awaiting_payment");
  if (lock) return false;
  try {
    const [q] = await checkDomains([row.hostname]);
    if (!q?.available || q.cost == null) throw new Error("unavailable");
    const years = Math.min(5, Math.max(1, opts.years ?? 1));
    if (q.price == null || !isDomainPaymentSufficient(q.price, years, opts.paidAmount, opts.currency)) {
      throw new Error("payment_amount_mismatch");
    }
    const reg = await registerDomain(row.hostname, years);
    const exp = reg?.expires_at ?? reg?.expiration_date ?? null;
    await db.from("domains").update({
      status: "pending_dns", provider: "cloudflare", provider_ref: String(reg?.id ?? reg?.registration_id ?? row.hostname),
      registered_at: new Date().toISOString(), cost: q.cost * years,
      expires_at: exp ?? new Date(Date.now() + years * 365 * 864e5).toISOString(),
    }).eq("id", row.id);
    await db.from("audit_logs").insert({ tenant_id: row.tenant_id, action: "domain.registered", entity: row.hostname, details: { cost: q.cost * years, price: row.price } as never });
    const grossUsd = Number(row.price ?? q.price * years);
    const registrarCostUsd = q.cost * years;
    const marginUsd = Math.max(0, Math.round((grossUsd - registrarCostUsd) * 100) / 100);
    const { error: marginLogError } = await db.from("platform_audit_logs").insert({
      action: "domain.margin.realized",
      details: { tenant_id: row.tenant_id, domain_id: row.id, hostname: row.hostname, payment_ref: opts.paymentRef,
        gross_usd: grossUsd, registrar_cost_usd: registrarCostUsd, platform_margin_usd: marginUsd, years, currency: "USD" },
    });
    if (marginLogError) console.error("Platform domain margin audit write failed:", marginLogError.message);
    return true;
  } catch (e) {
    console.error("domain fulfillment failed", row.hostname, (e as Error).message);
    await db.from("domains").update({ status: "failed_refund" }).eq("id", row.id);
    return false;
  }
}

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Wholesale yearly cost (USD) by TLD; resale = cost × 1.35 (ElooGo margin). */
const COST: Record<string, number> = { com: 11, net: 13, org: 12, io: 39, app: 15, co: 26, shop: 4, store: 5, africa: 18, bj: 30, ci: 30, sn: 30, fr: 9, biz: 15, online: 4 };
export const MARGIN = 1.35;

const host = z.string().trim().toLowerCase().regex(/^(?=.{3,253}$)([a-z0-9-]{1,63}\.)+[a-z]{2,24}$/, "Domaine invalide");

export const searchDomains = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ name: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,63}$/) }).parse(d))
  .handler(async ({ data }) => {
    const tlds = ["com", "app", "shop", "net", "org", "africa", "co", "io"];
    const results = await Promise.all(tlds.map(async (tld) => {
      const d = `${data.name}.${tld}`;
      let available: boolean | null = null;
      try {
        const r = await fetch(`https://rdap.org/domain/${d}`, { headers: { Accept: "application/rdap+json" }, redirect: "follow" });
        available = r.status === 404 ? true : r.ok ? false : null;
      } catch { available = null; }
      return { domain: d, available, price: Math.ceil((COST[tld] ?? 20) * MARGIN), currency: "USD" };
    }));
    return { results, registrar: Boolean(process.env["NAMECHEAP_API_KEY"] && process.env["NAMECHEAP_API_USER"]) };
  });

export const purchaseDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), domain: host }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("has_tenant_permission", { _tenant: data.tenantId, _perm: "settings.manage" });
    if (!ok) throw new Error("forbidden");
    if (!process.env["NAMECHEAP_API_KEY"] || !process.env["NAMECHEAP_API_USER"]) return { status: "not_configured" as const };
    // Registrar purchase is charged to the customer first (checkout), then registered by the webhook.
    return { status: "checkout_required" as const };
  });

export const verifyDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: dom } = await context.supabase.from("domains").select("id, hostname, verify_token, tenant_id").eq("id", data.id).single();
    if (!dom) throw new Error("forbidden");
    const q = async (name: string, type: string) => {
      const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, { headers: { Accept: "application/dns-json" } });
      const j = (await r.json()) as { Answer?: { data: string }[] };
      return (j.Answer ?? []).map((a) => a.data.replace(/"/g, ""));
    };
    const [txt, a] = await Promise.all([q(`_eloogo.${dom.hostname}`, "TXT"), q(dom.hostname, "A")]);
    const txtOk = txt.some((t) => t.includes(dom.verify_token));
    const aOk = a.includes("185.158.133.1");
    const status = txtOk && aOk ? "active" : txtOk ? "pending_a_record" : "pending_dns";
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("domains").update({ status }).eq("id", dom.id);
    return { status, txtOk, aOk };
  });

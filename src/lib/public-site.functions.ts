import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

function publicClient() {
  const url = process.env["SUPABASE_URL"]!;
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

export const getPublicSite = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ slug: z.string().min(1).max(60) }).parse(d))
  .handler(async ({ data }) => {
    const { data: site, error } = await publicClient().rpc("get_public_site", { p_slug: data.slug });
    if (error) {
      console.error("get_public_site", error);
      throw new Error("public_site_unavailable");
    }
    return (site ?? null) as unknown as PublicSite | null;
  });

/**
 * Validates and records a public contact, appointment, booking, or school pre-registration.
 * Uses a server-side client so the public form does not depend on anonymous table policies.
 */
export const submitPublicRequest = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    slug: z.string().trim().min(1).max(60),
    kind: z.enum(["lead", "appointment", "booking", "student"]),
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(6).max(30),
    email: z.string().trim().max(200).email().or(z.literal("")).optional(),
    message: z.string().max(2000).optional(),
    date: z.string().datetime().nullable().optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const slug = data.slug.toLowerCase();
    const { data: tenant, error: tenantError } = await supabaseAdmin
      .from("tenants")
      .select("id, sector, status")
      .eq("slug", slug)
      .maybeSingle();
    if (tenantError) {
      console.error("submitPublicRequest tenant lookup:", tenantError);
      throw new Error("Impossible de vérifier l'établissement. Réessayez.");
    }
    if (!tenant || tenant.status !== "active") throw new Error("Cet établissement n'est pas disponible pour le moment.");

    const allowedBySector: Record<string, string[]> = {
      school: ["student", "lead"],
      clinic: ["appointment", "lead"],
      hotel: ["booking", "lead"],
      construction: ["lead"],
      commerce: ["lead"],
      restaurant: ["lead"],
    };
    if (!(allowedBySector[tenant.sector] ?? ["lead"]).includes(data.kind)) {
      throw new Error("Ce formulaire ne correspond pas au secteur de l'établissement.");
    }
    if (data.date && new Date(data.date).getTime() < Date.now() - 60 * 60 * 1000) {
      throw new Error("La date choisie doit être dans le futur.");
    }

    const { count, error: rateError } = await supabaseAdmin
      .from("records")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenant.id)
      .eq("kind", data.kind)
      .gt("created_at", new Date(Date.now() - 60_000).toISOString())
      .eq("data->>phone", data.phone);
    if (rateError) {
      console.error("submitPublicRequest rate check:", rateError);
      throw new Error("Impossible de vérifier la demande. Réessayez.");
    }
    if ((count ?? 0) >= 3) throw new Error("Trop de demandes en peu de temps. Réessayez dans une minute.");

    const { error: insertError } = await supabaseAdmin.from("records").insert({
      tenant_id: tenant.id,
      kind: data.kind,
      title: data.name,
      status: "nouveau",
      starts_at: data.date ?? null,
      data: {
        phone: data.phone,
        email: data.email ?? "",
        message: data.message ?? "",
        source: "site",
      },
    });
    if (insertError) {
      console.error("submitPublicRequest insert:", insertError);
      throw new Error("Le dossier n'a pas pu être enregistré. Veuillez réessayer.");
    }
    return { ok: true as const };
  });

export const listPublicSlugs = createServerFn({ method: "GET" }).handler(async () => {
  const { data } = await publicClient().rpc("list_public_slugs");
  return (data ?? []) as { slug: string; published_at: string }[];
});

export type PublicSite = {
  tenant: { id: string; slug: string; name: string; sector: string; currency: string; locale: string; phone?: string; email?: string; address?: string; city?: string; country?: string; accepts_delivery: boolean; accepts_takeaway: boolean; branding: boolean; payment_methods?: string[]; mobile_money_number?: string | null; bank_details?: string | null };
  template: string;
  content: import("@/modules/sites/templates").SiteContent;
  published_at: string;
  categories: { id: string; name: string }[];
  items: { id: string; category_id: string | null; name: string; description?: string; price: number; image_url?: string; allergens: string[] }[];
  zones: { id: string; name: string; fee: number; min_order: number }[];
  reviews: { author: string; rating: number; comment?: string }[];
  records?: { id: string; kind: string; title: string; status: string | null; amount: number | null; data: Record<string, string> }[];
};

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

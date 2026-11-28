import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

const productFiltersSchema = z.object({
  countryCode: z.string().regex(/^[A-Z]{2}$/).optional(),
  categoryId: z.string().uuid().optional(),
  query: z.string().trim().min(1).max(100).optional(),
  limit: z.number().int().min(1).max(48).default(24),
  offset: z.number().int().min(0).max(100_000).default(0),
});
export type MarketplaceProductFilters = z.input<typeof productFiltersSchema>;

export async function listMarketplaceProducts(input: MarketplaceProductFilters = {}) {
  const filters = productFiltersSchema.parse(input);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Keep the generated-schema cast isolated until the dedicated migrations are reviewed and applied.
  const db = supabaseAdmin as unknown as SupabaseClient<any>;
  let query = db.from("mp_products")
    .select("id,slug,title,description,brand,currency,price_minor,compare_at_price_minor,condition,category_id,store:mp_stores!inner(id,slug,name,country_code,seller:mp_seller_accounts!inner(status,verification_status))", { count: "exact" })
    .eq("product_status", "published").eq("store.status", "published")
    .eq("store.seller.status", "active").eq("store.seller.verification_status", "verified")
    .order("created_at", { ascending: false })
    .range(filters.offset, filters.offset + filters.limit - 1);
  if (filters.countryCode) query = query.eq("store.country_code", filters.countryCode);
  if (filters.categoryId) query = query.eq("category_id", filters.categoryId);
  if (filters.query) {
    const escaped = filters.query.replace(/[,%()]/g, " ").trim();
    if (escaped) query = query.ilike("title", `%${escaped}%`);
  }
  const { data, error, count } = await query;
  if (error) {
    console.error("[marketplace/catalog] catalogue query failed", error);
    throw new Error("MARKETPLACE_CATALOG_UNAVAILABLE");
  }
  return { items: data ?? [], total: count ?? 0, limit: filters.limit, offset: filters.offset };
}

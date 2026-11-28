import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

const productFiltersSchema = z.object({
  countryCode: z.string().regex(/^[A-Z]{2}$/).optional(),
  categoryId: z.string().uuid().optional(),
  query: z.string().trim().min(1).max(100).optional(),
  limit: z.number().int().min(1).max(48).default(24),
  offset: z.number().int().min(0).max(100_000).default(0),
  ids: z.array(z.string().uuid()).max(48).optional(),
});
export type MarketplaceProductFilters = z.input<typeof productFiltersSchema>;

function database() {
  return import("@/integrations/supabase/client.server").then(({ supabaseAdmin }) =>
    supabaseAdmin as unknown as SupabaseClient<any>,
  );
}

export async function listMarketplaceProducts(input: MarketplaceProductFilters = {}) {
  const filters = productFiltersSchema.parse(input);
  const db = await database();
  let query = db.from("mp_products")
    .select("id,slug,title,description,brand,currency,price_minor,compare_at_price_minor,condition,category_id,media:mp_product_media(id,object_key,media_type,alt_text,sort_order),variants:mp_product_variants!inner(id,sku,title,price_minor,active,inventory:mp_inventory(quantity_available,quantity_reserved)),store:mp_stores!inner(id,slug,name,country_code,seller:mp_seller_accounts!inner(status,verification_status))", { count: "exact" })
    .eq("product_status", "published").eq("store.status", "published")
    .eq("store.seller.status", "active").eq("store.seller.verification_status", "verified")
    .eq("variants.active", true)
    .order("created_at", { ascending: false })
    .range(filters.offset, filters.offset + filters.limit - 1);
  if (filters.countryCode) query = query.eq("store.country_code", filters.countryCode);
  if (filters.categoryId) query = query.eq("category_id", filters.categoryId);
  if (filters.ids?.length) query = query.in("id", filters.ids);
  if (filters.query) {
    const escaped = filters.query.replace(/[,%()]/g, " ").trim();
    if (escaped) query = query.or(`title.ilike.%${escaped}%,description.ilike.%${escaped}%,brand.ilike.%${escaped}%`);
  }
  const { data, error, count } = await query;
  if (error) {
    console.error("[marketplace/catalog] catalogue query failed", error);
    throw new Error("MARKETPLACE_CATALOG_UNAVAILABLE");
  }
  return { items: data ?? [], total: count ?? 0, limit: filters.limit, offset: filters.offset };
}

export async function listMarketplaceCategories() {
  const db = await database();
  const { data, error } = await db.from("mp_categories")
    .select("id,parent_id,slug,name_en,name_fr,sort_order")
    .eq("enabled", true).order("sort_order").order("name_fr");
  if (error) {
    console.error("[marketplace/catalog] category query failed", error);
    throw new Error("MARKETPLACE_CATEGORIES_UNAVAILABLE");
  }
  return data ?? [];
}

export async function getMarketplaceProductBySlug(slug: string) {
  const parsed = z.string().trim().min(1).max(180).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).parse(slug);
  const db = await database();
  const { data, error } = await db.from("mp_products")
    .select("id,slug,title,description,brand,currency,price_minor,compare_at_price_minor,condition,category_id,media:mp_product_media(id,object_key,media_type,alt_text,sort_order),variants:mp_product_variants!inner(id,sku,title,price_minor,active,inventory:mp_inventory(quantity_available,quantity_reserved)),store:mp_stores!inner(id,slug,name,description,country_code,seller:mp_seller_accounts!inner(status,verification_status))")
    .eq("slug", parsed).eq("product_status", "published")
    .eq("store.status", "published").eq("store.seller.status", "active")
    .eq("store.seller.verification_status", "verified").eq("variants.active", true)
    .maybeSingle();
  if (error) throw new Error("MARKETPLACE_PRODUCT_UNAVAILABLE");
  return data;
}

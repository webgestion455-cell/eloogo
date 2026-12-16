import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

const productFiltersSchema = z.object({
  countryCode: z.string().regex(/^[A-Z]{2}$/).optional(),
  categoryId: z.string().uuid().optional(),
  query: z.string().trim().min(1).max(100).optional(),
  limit: z.number().int().min(1).max(48).default(24),
  offset: z.number().int().min(0).max(100_000).default(0),
  ids: z.array(z.string().uuid()).max(48).optional(),
  storeId: z.string().uuid().optional(),
});
export type MarketplaceProductFilters = z.input<typeof productFiltersSchema>;

function database() {
  return import("@/integrations/supabase/client.server").then(({ supabaseAdmin }) =>
    supabaseAdmin as unknown as SupabaseClient<any>,
  );
}

async function withSignedMedia<T extends { media?: Array<{ object_key: string }> }>(items: T[]) {
  const { getMarketplaceMediaReadUrl } = await import("./media.service.server");
  return Promise.all(items.map(async item => ({ ...item, media: await Promise.all((item.media ?? []).map(async asset => ({ ...asset, url: await getMarketplaceMediaReadUrl(asset.object_key) }))) })));
}

export async function listMarketplaceProducts(input: MarketplaceProductFilters = {}) {
  const filters = productFiltersSchema.parse(input);
  const db = await database();
  let query = db.from("mp_products")
    .select("id,slug,title,short_description,description,brand,product_type,currency,price_minor,compare_at_price_minor,condition,category_id,media:mp_product_media(id,object_key,media_type,alt_text,sort_order),variants:mp_product_variants!inner(id,sku,title,price_minor,active,inventory:mp_inventory(quantity_available,quantity_reserved)),store:mp_stores!inner(id,slug,name,country_code,country:mp_countries!inner(enabled),seller:mp_seller_accounts!inner(status,verification_status))", { count: "exact" })
    .eq("product_status", "published").eq("store.status", "published").eq("store.country.enabled", true)
    .eq("store.seller.status", "active").eq("store.seller.verification_status", "verified")
    .eq("variants.active", true)
    .order("created_at", { ascending: false })
    .range(filters.offset, filters.offset + filters.limit - 1);
  if (filters.countryCode) query = query.eq("store.country_code", filters.countryCode);
  if (filters.categoryId) query = query.eq("category_id", filters.categoryId);
  if (filters.ids?.length) query = query.in("id", filters.ids);
  if (filters.storeId) query = query.eq("store_id", filters.storeId);
  if (filters.query) {
    const escaped = filters.query.replace(/[,%()]/g, " ").trim();
    if (escaped) query = query.ilike("title", `%${escaped}%`);
  }
  const { data, error, count } = await query;
  if (error) {
    console.error("[marketplace/catalog] catalogue query failed", error);
    throw new Error("MARKETPLACE_CATALOG_UNAVAILABLE");
  }
  return { items: await withSignedMedia((data ?? []) as any[]), total: count ?? 0, limit: filters.limit, offset: filters.offset };
}

export async function listMarketplaceCategories() {
  const db = await database();
  // Return the complete enabled taxonomy, not only categories that already have products.
  // Empty departments and subcategories must remain discoverable while sellers populate them.
  const { data, error } = await db.from("mp_categories")
    .select("id,parent_id,slug,name_en,name_fr,sort_order")
    .eq("enabled", true)
    .order("sort_order").order("name_fr");
  if (error) {
    console.error("[marketplace/catalog] category query failed", error);
    throw new Error("MARKETPLACE_CATEGORIES_UNAVAILABLE");
  }
  const categories = data ?? [];
  const { data: images, error: imageError } = await db.from("mp_category_images")
    .select("category_id,public_url");
  if (imageError) {
    console.error("[marketplace/catalog] category image lookup failed", imageError);
    throw new Error("MARKETPLACE_CATEGORY_IMAGES_UNAVAILABLE");
  }
  const imageByCategory = new Map((images ?? []).map((image: any) => [image.category_id, image.public_url]));
  return categories.map((category: any) => ({
    ...category,
    image_url: imageByCategory.get(category.id) ?? null,
  }));
}

export async function getMarketplaceProductBySlug(slug: string) {
  // Product slugs are unique per store, so public detail routes use the immutable UUID.
  const parsed = z.string().uuid().parse(slug);
  const db = await database();
  const { data, error } = await db.from("mp_products")
    .select("id,slug,title,short_description,description,brand,product_type,currency,price_minor,compare_at_price_minor,condition,category_id,media:mp_product_media(id,object_key,media_type,alt_text,sort_order),variants:mp_product_variants!inner(id,sku,title,price_minor,active,inventory:mp_inventory(quantity_available,quantity_reserved)),store:mp_stores!inner(id,slug,name,description,country_code,country:mp_countries!inner(enabled),seller:mp_seller_accounts!inner(status,verification_status))")
    .eq("id", parsed).eq("product_status", "published")
    .eq("store.status", "published").eq("store.country.enabled", true).eq("store.seller.status", "active")
    .eq("store.seller.verification_status", "verified").eq("variants.active", true)
    .maybeSingle();
  if (error) throw new Error("MARKETPLACE_PRODUCT_UNAVAILABLE");
  if (!data) return null;
  const [product] = await withSignedMedia([data] as any[]);
  return product;
}

export async function getMarketplaceStoreBySlug(slug:string){
 const parsed=z.string().trim().min(3).max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).parse(slug);
 const db=await database();
 const {data:store,error}=await db.from("mp_stores").select("id,slug,name,description,country_code,country:mp_countries!inner(enabled),logo_object_key,banner_object_key,seller:mp_seller_accounts!inner(display_name,status,verification_status)").eq("slug",parsed).eq("status","published").eq("country.enabled",true).eq("seller.status","active").eq("seller.verification_status","verified").maybeSingle();
 if(error)throw new Error("MARKETPLACE_STORE_UNAVAILABLE");if(!store)return null;
 const products=await listMarketplaceProducts({storeId:store.id,limit:48});
 const seller=Array.isArray(store.seller)?store.seller[0]:store.seller;
 return {store:{...store,seller},products:products.items};
}

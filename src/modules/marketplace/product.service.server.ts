import { z } from "zod";

const productInputSchema = z.object({
  storeId: z.string().uuid(),
  categoryId: z.string().uuid(),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+([a-z0-9-]*[a-z0-9])?$/).min(3).max(100),
  title: z.string().trim().min(2).max(180),
  description: z.string().trim().max(20_000).default(""),
  brand: z.string().trim().max(100).optional(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  priceMinor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  compareAtPriceMinor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  condition: z.enum(["new", "used", "refurbished"]).default("new"),
});

export type MarketplaceProductInput = z.input<typeof productInputSchema>;

export async function createMarketplaceProduct(request: Request, input: MarketplaceProductInput) {
  const parsed = productInputSchema.parse(input);
  if (parsed.compareAtPriceMinor !== undefined && parsed.compareAtPriceMinor < parsed.priceMinor) {
    throw new Error("MARKETPLACE_COMPARE_PRICE_INVALID");
  }

  const authorization = request.headers.get("authorization") ?? "";
  const token = /^Bearer\s+(.+)$/i.exec(authorization)?.[1];
  if (!token) throw new Error("MARKETPLACE_AUTH_REQUIRED");

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token);
  const userId = authData.user?.id;
  if (authError || !userId) throw new Error("MARKETPLACE_AUTH_INVALID");

  const { data: store, error: storeError } = await supabaseAdmin
    .from("mp_stores")
    .select("id,status,seller:mp_seller_accounts!inner(owner_user_id,status,verification_status)")
    .eq("id", parsed.storeId)
    .maybeSingle();

  if (storeError) throw new Error("MARKETPLACE_STORE_LOOKUP_FAILED");
  const seller = Array.isArray(store?.seller) ? store.seller[0] : store?.seller;
  if (!store || seller?.owner_user_id !== userId) throw new Error("MARKETPLACE_STORE_FORBIDDEN");
  if (seller.status !== "active" || seller.verification_status !== "verified") {
    throw new Error("MARKETPLACE_SELLER_NOT_VERIFIED");
  }
  if (store.status === "suspended" || store.status === "closed") {
    throw new Error("MARKETPLACE_STORE_NOT_AVAILABLE");
  }

  const { data: category, error: categoryError } = await supabaseAdmin
    .from("mp_categories")
    .select("id,enabled")
    .eq("id", parsed.categoryId)
    .maybeSingle();
  if (categoryError) throw new Error("MARKETPLACE_CATEGORY_LOOKUP_FAILED");
  if (!category?.enabled) throw new Error("MARKETPLACE_CATEGORY_UNAVAILABLE");

  const { data, error } = await supabaseAdmin
    .from("mp_products")
    .insert({
      store_id: parsed.storeId,
      category_id: parsed.categoryId,
      slug: parsed.slug,
      title: parsed.title,
      description: parsed.description,
      brand: parsed.brand || null,
      currency: parsed.currency,
      price_minor: parsed.priceMinor,
      compare_at_price_minor: parsed.compareAtPriceMinor ?? null,
      condition: parsed.condition,
      product_status: "draft",
    })
    .select("id,slug,title,product_status,price_minor,currency")
    .single();

  if (error || !data) {
    console.error("[marketplace/product] product creation failed", error);
    throw new Error("MARKETPLACE_PRODUCT_CREATE_FAILED");
  }
  return data;
}

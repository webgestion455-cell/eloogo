import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authorizeAuthenticatedSession } from "@/lib/server/authorization";

const productInputSchema = z.object({
  storeId: z.string().uuid(), categoryId: z.string().uuid(),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+([a-z0-9-]*[a-z0-9])?$/).min(3).max(100),
  title: z.string().trim().min(2).max(180), shortDescription: z.string().trim().max(320).default(""), description: z.string().trim().max(20_000).default(""),
  brand: z.string().trim().max(100).optional(), currency: z.string().regex(/^[A-Z]{3}$/),
  priceMinor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  compareAtPriceMinor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  condition: z.enum(["new", "used", "refurbished"]).default("new"),
  initialQuantity: z.number().int().min(0).max(10_000_000).default(0),
});
export type MarketplaceProductInput = z.input<typeof productInputSchema>;

export async function createMarketplaceProduct(request: Request, input: MarketplaceProductInput) {
  const parsed = productInputSchema.parse(input);
  if (parsed.compareAtPriceMinor !== undefined && parsed.compareAtPriceMinor < parsed.priceMinor) {
    throw new Error("MARKETPLACE_COMPARE_PRICE_INVALID");
  }
  const token = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) throw new Error("MARKETPLACE_AUTH_REQUIRED");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as SupabaseClient<any>;
  const session = await authorizeAuthenticatedSession(db, token);
  const userId = session?.userId;
  if (!userId) throw new Error("MARKETPLACE_AUTH_INVALID");

  const { data: store, error: storeError } = await db.from("mp_stores")
    .select("id,status,seller:mp_seller_accounts!inner(owner_user_id,status,verification_status)")
    .eq("id", parsed.storeId).maybeSingle();
  if (storeError) throw new Error("MARKETPLACE_STORE_LOOKUP_FAILED");
  const seller = Array.isArray(store?.seller) ? store.seller[0] : store?.seller;
  if (!store || seller?.owner_user_id !== userId) throw new Error("MARKETPLACE_STORE_FORBIDDEN");
  if (seller.status !== "active" || seller.verification_status !== "verified") {
    throw new Error("MARKETPLACE_SELLER_NOT_VERIFIED");
  }
  if (store.status === "suspended" || store.status === "closed") throw new Error("MARKETPLACE_STORE_NOT_AVAILABLE");

  const { data: category, error: categoryError } = await db.from("mp_categories")
    .select("id,enabled").eq("id", parsed.categoryId).maybeSingle();
  if (categoryError) throw new Error("MARKETPLACE_CATEGORY_LOOKUP_FAILED");
  if (!category?.enabled) throw new Error("MARKETPLACE_CATEGORY_UNAVAILABLE");

  const { data, error } = await db.rpc("mp_create_product_with_default_variant", {
    p_store_id: parsed.storeId,
    p_category_id: parsed.categoryId,
    p_slug: parsed.slug,
    p_title: parsed.title,
    p_description: parsed.description,
    p_brand: parsed.brand ?? null,
    p_currency: parsed.currency,
    p_price_minor: parsed.priceMinor,
    p_compare_at_price_minor: parsed.compareAtPriceMinor ?? null,
    p_condition: parsed.condition,
    p_initial_quantity: parsed.initialQuantity,
  });
  if (error || !data) {
    console.error("[marketplace/product] atomic product creation failed", error);
    if (error?.message?.includes("marketplace_category_unavailable")) throw new Error("MARKETPLACE_CATEGORY_UNAVAILABLE");
    if (error?.message?.includes("marketplace_seller_not_eligible")) throw new Error("MARKETPLACE_SELLER_NOT_VERIFIED");
    if (error?.message?.includes("marketplace_initial_stock_invalid")) throw new Error("MARKETPLACE_INITIAL_STOCK_INVALID");
    throw new Error("MARKETPLACE_PRODUCT_CREATE_FAILED");
  }
  const {error:summaryError}=await db.from("mp_products").update({short_description:parsed.shortDescription}).eq("id",String((data as any).id));
  if(summaryError)throw new Error("MARKETPLACE_PRODUCT_SUMMARY_SAVE_FAILED");
  return data;
}

const productUpdateSchema=z.object({
 categoryId:z.string().uuid(),slug:z.string().trim().toLowerCase().regex(/^[a-z0-9]+([a-z0-9-]*[a-z0-9])?$/).min(3).max(100),
 title:z.string().trim().min(2).max(180),shortDescription:z.string().trim().max(320).default(""),description:z.string().trim().max(20000).default(""),
 brand:z.string().trim().max(100).optional(),priceMinor:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
 compareAtPriceMinor:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),condition:z.enum(["new","used","refurbished"])
});
export async function updateMarketplaceProduct(request:Request,productId:string,input:unknown){
 const parsed=productUpdateSchema.parse(input);if(parsed.compareAtPriceMinor!==undefined&&parsed.compareAtPriceMinor<parsed.priceMinor)throw new Error("MARKETPLACE_COMPARE_PRICE_INVALID");
 const token=/^Bearer\s+(.+)$/i.exec(request.headers.get("authorization")??"")?.[1];if(!token)throw new Error("MARKETPLACE_AUTH_REQUIRED");
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");const db=supabaseAdmin as unknown as SupabaseClient<any>;
 const {data:auth,error:authError}=await db.auth.getUser(token);const userId=auth.user?.id;if(authError||!userId)throw new Error("MARKETPLACE_AUTH_INVALID");
 const {data:product,error:productError}=await db.from("mp_products").select("id,store_id,product_status,currency,store:mp_stores!inner(seller:mp_seller_accounts!inner(owner_user_id,status,verification_status))").eq("id",productId).maybeSingle();
 if(productError)throw new Error("MARKETPLACE_PRODUCT_LOOKUP_FAILED");const store=Array.isArray(product?.store)?product.store[0]:product?.store;const seller=Array.isArray(store?.seller)?store.seller[0]:store?.seller;
 if(!product||seller?.owner_user_id!==userId)throw new Error("MARKETPLACE_PRODUCT_FORBIDDEN");
 if(seller.status!=="active"||seller.verification_status!=="verified")throw new Error("MARKETPLACE_SELLER_NOT_VERIFIED");
 if(["suspended","archived"].includes(product.product_status))throw new Error("MARKETPLACE_PRODUCT_NOT_EDITABLE");
 const {data:category,error:categoryError}=await db.from("mp_categories").select("id,enabled").eq("id",parsed.categoryId).maybeSingle();if(categoryError||!category?.enabled)throw new Error("MARKETPLACE_CATEGORY_UNAVAILABLE");
 const nextStatus=product.product_status==="published"?"pending_review":product.product_status;
 const {data:updated,error:updateError}=await db.from("mp_products").update({category_id:parsed.categoryId,slug:parsed.slug,title:parsed.title,short_description:parsed.shortDescription,description:parsed.description,brand:parsed.brand??null,price_minor:parsed.priceMinor,compare_at_price_minor:parsed.compareAtPriceMinor??null,condition:parsed.condition,product_status:nextStatus,updated_at:new Date().toISOString()}).eq("id",productId).select("id,slug,title,product_status,price_minor,currency").single();
 if(updateError)throw new Error("MARKETPLACE_PRODUCT_UPDATE_FAILED");
 return updated;
}

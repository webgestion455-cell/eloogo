import type { SupabaseClient } from "@supabase/supabase-js";

function adminClient() {
  return import("@/integrations/supabase/client.server").then(({ supabaseAdmin }) =>
    supabaseAdmin as unknown as SupabaseClient<any>,
  );
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function resolveIdentity(request: Request, db: SupabaseClient<any>) {
  const token = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (token) {
    const { data, error } = await db.auth.getUser(token);
    if (error || !data.user?.id) throw new Error("MARKETPLACE_AUTH_INVALID");
    return { buyerId: data.user.id, guestHash: null as string | null };
  }
  const guestToken = request.headers.get("x-marketplace-guest-token");
  if (!guestToken || !/^[A-Za-z0-9_-]{32,160}$/.test(guestToken)) {
    throw new Error("MARKETPLACE_CART_ACCESS_REQUIRED");
  }
  return { buyerId: null, guestHash: await sha256(guestToken) };
}

/** Returns current server prices; cart contents are never trusted as a price quote. */
export async function getMarketplaceCart(request: Request) {
  const db = await adminClient();
  const identity = await resolveIdentity(request, db);
  let query = db.from("mp_carts").select("id,currency,status,expires_at,updated_at")
    .eq("status", "active").or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`).limit(1);
  query = identity.buyerId
    ? query.eq("buyer_user_id", identity.buyerId)
    : query.eq("guest_session_hash", identity.guestHash);
  const { data: cart, error: cartError } = await query.maybeSingle();
  if (cartError) throw new Error("MARKETPLACE_CART_LOOKUP_FAILED");
  if (!cart) return { cart: null, items: [], subtotalMinor: 0, currency: null };

  const { data, error } = await db.from("mp_cart_items")
    .select("id,variant_id,quantity,variant:mp_product_variants!inner(id,sku,title,price_minor,active,inventory:mp_inventory!inner(quantity_available,quantity_reserved),product:mp_products!inner(id,slug,title,currency,price_minor,product_status,product_type,media:mp_product_media(object_key,media_type,alt_text,sort_order),store:mp_stores!inner(id,slug,name,status,seller:mp_seller_accounts!inner(status,verification_status))))")
    .eq("cart_id", cart.id).order("created_at", { ascending: true });
  if (error) throw new Error("MARKETPLACE_CART_ITEMS_LOOKUP_FAILED");

  const mediaService = await import("./media.service.server");
  const items = await Promise.all((data ?? []).map(async (item: any) => {
    const variant = Array.isArray(item.variant) ? item.variant[0] : item.variant;
    const product = Array.isArray(variant?.product) ? variant.product[0] : variant?.product;
    const inventory = Array.isArray(variant?.inventory) ? variant.inventory[0] : variant?.inventory;
    const stockAvailable = Math.max(0, Number(inventory?.quantity_available ?? 0) - Number(inventory?.quantity_reserved ?? 0));
    const store = Array.isArray(product?.store) ? product.store[0] : product?.store;
    const seller = Array.isArray(store?.seller) ? store.seller[0] : store?.seller;
    const media = (product?.media ?? []).filter((asset: any) => asset.media_type === "image").sort((a: any,b: any) => Number(a.sort_order??0)-Number(b.sort_order??0));
    const imageUrl = media[0]?.object_key ? await mediaService.getMarketplaceMediaReadUrl(media[0].object_key) : null;
    const eligible = Boolean(variant?.active && (product?.product_type === "digital" || stockAvailable >= item.quantity) && product?.product_status === "published"
      && store?.status === "published" && seller?.status === "active"
      && seller?.verification_status === "verified" && product?.currency === cart.currency);
    const unitPriceMinor = BigInt(String(variant?.price_minor ?? product?.price_minor ?? 0));
    const lineTotalMinor = unitPriceMinor * BigInt(item.quantity);
    return {
      id: item.id,
      variantId: item.variant_id,
      quantity: item.quantity,
      productId: product?.id ?? null,
      productSlug: product?.slug ?? null,
      productTitle: product?.title ?? "Unavailable product",
      productType: product?.product_type === "digital" ? "digital" : "physical",
      imageUrl,
      variantTitle: variant?.title ?? null,
      sku: variant?.sku ?? null,
      storeName: store?.name ?? null,
      unitPriceMinor: unitPriceMinor.toString(),
      lineTotalMinor: lineTotalMinor.toString(),
      currency: cart.currency,
      available: eligible,
      stockAvailable,
    };
  }));
  const subtotalMinor = items.reduce((sum: bigint, item: any) => sum + (item.available ? BigInt(item.lineTotalMinor) : 0n), 0n).toString();
  return { cart, items, subtotalMinor, currency: cart.currency };
}

export async function removeMarketplaceCartItem(request: Request, itemId: string) {
  const db = await adminClient();
  const identity = await resolveIdentity(request, db);
  let query = db.from("mp_carts").select("id").eq("status", "active").limit(1);
  query = identity.buyerId
    ? query.eq("buyer_user_id", identity.buyerId)
    : query.eq("guest_session_hash", identity.guestHash);
  const { data: cart, error: cartError } = await query.maybeSingle();
  if (cartError) throw new Error("MARKETPLACE_CART_LOOKUP_FAILED");
  if (!cart) return { removed: false };

  const { data, error } = await db.from("mp_cart_items").delete()
    .eq("id", itemId).eq("cart_id", cart.id).select("id").maybeSingle();
  if (error) throw new Error("MARKETPLACE_CART_ITEM_REMOVE_FAILED");
  return { removed: Boolean(data) };
}

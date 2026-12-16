import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

const cartInputSchema = z.object({
  variantId: z.string().uuid(),
  quantity: z.number().int().min(1).max(1000),
  currency: z.string().regex(/^[A-Z]{3}$/),
});
type CartInput = z.infer<typeof cartInputSchema>;

function adminClient() {
  return import("@/integrations/supabase/client.server").then(({ supabaseAdmin }) =>
    supabaseAdmin as unknown as SupabaseClient<any>,
  );
}

async function resolveBuyer(request: Request, db: SupabaseClient<any>) {
  const token = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user?.id) throw new Error("MARKETPLACE_AUTH_INVALID");
  return data.user.id;
}

function guestTokenFromRequest(request: Request) {
  const token = request.headers.get("x-marketplace-guest-token");
  if (!token || !/^[A-Za-z0-9_-]{32,160}$/.test(token)) return null;
  return token;
}

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Returns a server-owned cart. Guest credentials are returned once and only their
 * SHA-256 digest is persisted. Authenticated carts are bound to the verified user.
 */
export async function setMarketplaceCartItem(request: Request, input: CartInput) {
  const parsed = cartInputSchema.parse(input);
  const db = await adminClient();
  const buyerId = await resolveBuyer(request, db);
  const guestToken = buyerId ? null : guestTokenFromRequest(request);
  if (!buyerId && !guestToken) throw new Error("MARKETPLACE_GUEST_TOKEN_REQUIRED");

  let cartQuery = db.from("mp_carts").select("id,currency,status")
    .eq("status", "active").or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`).limit(1);
  cartQuery = buyerId
    ? cartQuery.eq("buyer_user_id", buyerId)
    : cartQuery.eq("guest_session_hash", await sha256(guestToken!));
  const { data: existing, error: lookupError } = await cartQuery.maybeSingle();
  if (lookupError) throw new Error("MARKETPLACE_CART_LOOKUP_FAILED");

  let cart = existing;
  if (!cart) {
    const { data: created, error: createError } = await db.from("mp_carts")
      .insert({
        buyer_user_id: buyerId,
        guest_session_hash: guestToken ? await sha256(guestToken) : null,
        currency: parsed.currency,
        status: "active",
        expires_at: buyerId ? null : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      })
      .select("id,currency,status").single();
    if (createError || !created) {
      // A concurrent first request may have won the unique active-cart constraint.
      if (createError?.code === "23505") throw new Error("MARKETPLACE_CART_RETRY");
      throw new Error("MARKETPLACE_CART_CREATE_FAILED");
    }
    cart = created;
  }

  if (cart.currency !== parsed.currency) throw new Error("MARKETPLACE_CART_CURRENCY_MISMATCH");

  const { data, error } = await db.rpc("mp_set_cart_item", {
    p_cart_id: cart.id,
    p_variant_id: parsed.variantId,
    p_quantity: parsed.quantity,
  });
  if (error || !data) {
    const message = error?.message ?? "";
    if (message.includes("marketplace_insufficient_stock")) throw new Error("MARKETPLACE_INSUFFICIENT_STOCK");
    if (message.includes("marketplace_product_unavailable")) throw new Error("MARKETPLACE_PRODUCT_UNAVAILABLE");
    if (message.includes("marketplace_digital_file_missing")) throw new Error("MARKETPLACE_DIGITAL_FILE_MISSING");
    if (message.includes("marketplace_cart_currency_mismatch")) throw new Error("MARKETPLACE_CART_CURRENCY_MISMATCH");
    throw new Error("MARKETPLACE_CART_ITEM_UPDATE_FAILED");
  }

  return {
    cartId: cart.id,
    item: data,
    ...(guestToken ? { guestToken } : {}),
  };
}


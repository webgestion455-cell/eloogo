import { z } from "zod";

const sellerRegistrationSchema = z.object({
  sellerKind: z.enum(["individual", "professional", "business"]),
  countryCode: z.string().regex(/^[A-Z]{2}$/),
  displayName: z.string().trim().min(2).max(120),
  legalName: z.string().trim().max(180).optional(),
  storeName: z.string().trim().min(2).max(120),
  storeSlug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+([a-z0-9-]*[a-z0-9])?$/).min(3).max(64),
  description: z.string().trim().max(2000).optional(),
});

export type SellerRegistrationInput = z.input<typeof sellerRegistrationSchema>;

function readBearerToken(request: Request): string {
  const authorization = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  if (!match?.[1]) throw new Error("MARKETPLACE_AUTH_REQUIRED");
  return match[1];
}

/**
 * Creates a Marketplace seller account and initial store for the authenticated
 * ElooGo identity. This does not convert existing tenant/client profiles.
 */
export async function registerMarketplaceSeller(request: Request, input: SellerRegistrationInput) {
  const parsed = sellerRegistrationSchema.parse(input);
  const token = readBearerToken(request);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token);
  const userId = authData.user?.id;
  if (authError || !userId) throw new Error("MARKETPLACE_AUTH_INVALID");

  const { data: country, error: countryError } = await supabaseAdmin
    .from("mp_countries")
    .select("country_code,enabled")
    .eq("country_code", parsed.countryCode)
    .maybeSingle();

  if (countryError) throw new Error("MARKETPLACE_COUNTRY_LOOKUP_FAILED");
  if (!country?.enabled) throw new Error("MARKETPLACE_SELLER_COUNTRY_NOT_OPEN");

  const { data: existing, error: existingError } = await supabaseAdmin
    .from("mp_seller_accounts")
    .select("id")
    .eq("owner_user_id", userId)
    .maybeSingle();

  if (existingError) throw new Error("MARKETPLACE_SELLER_LOOKUP_FAILED");
  if (existing) throw new Error("MARKETPLACE_SELLER_ALREADY_REGISTERED");

  const { data: seller, error: sellerError } = await supabaseAdmin
    .from("mp_seller_accounts")
    .insert({
      owner_user_id: userId,
      seller_kind: parsed.sellerKind,
      country_code: parsed.countryCode,
      display_name: parsed.displayName,
      legal_name: parsed.legalName || null,
    })
    .select("id,seller_kind,country_code,display_name,verification_status,status")
    .single();

  if (sellerError || !seller) {
    console.error("[marketplace/seller] seller creation failed", sellerError);
    throw new Error("MARKETPLACE_SELLER_CREATE_FAILED");
  }

  const { data: store, error: storeError } = await supabaseAdmin
    .from("mp_stores")
    .insert({
      seller_account_id: seller.id,
      country_code: parsed.countryCode,
      slug: parsed.storeSlug,
      name: parsed.storeName,
      description: parsed.description || null,
      status: "draft",
    })
    .select("id,slug,name,status")
    .single();

  if (storeError || !store) {
    // Compensate the first write; preserve the original error in server logs.
    const { error: rollbackError } = await supabaseAdmin
      .from("mp_seller_accounts")
      .delete()
      .eq("id", seller.id)
      .eq("owner_user_id", userId);
    console.error("[marketplace/seller] store creation failed", { storeError, rollbackError });
    throw new Error("MARKETPLACE_STORE_CREATE_FAILED");
  }

  return { seller, store };
}

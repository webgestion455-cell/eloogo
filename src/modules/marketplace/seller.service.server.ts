import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authorizeAuthenticatedSession } from "@/lib/server/authorization";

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
  const match = /^Bearer\\s+(.+)$/i.exec(request.headers.get("authorization") ?? "");
  if (!match?.[1]) throw new Error("MARKETPLACE_AUTH_REQUIRED");
  return match[1];
}

/** Creates seller and initial store in one database transaction via a restricted RPC. */
export async function registerMarketplaceSeller(request: Request, input: SellerRegistrationInput) {
  const parsed = sellerRegistrationSchema.parse(input);
  const token = readBearerToken(request);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as SupabaseClient<any>;
  const session = await authorizeAuthenticatedSession(db, token);
  const userId = session?.userId;
  if (!userId) throw new Error("MARKETPLACE_AUTH_INVALID");

  const { data, error } = await db.rpc("mp_create_seller_and_store", {
    p_owner_user_id: userId,
    p_seller_kind: parsed.sellerKind,
    p_country_code: parsed.countryCode,
    p_display_name: parsed.displayName,
    p_legal_name: parsed.legalName ?? null,
    p_store_name: parsed.storeName,
    p_store_slug: parsed.storeSlug,
    p_description: parsed.description ?? null,
  });
  if (error || !data) {
    console.error("[marketplace/seller] atomic onboarding failed", error);
    if (error?.message?.includes("marketplace_seller_country_not_open")) {
      throw new Error("MARKETPLACE_SELLER_COUNTRY_NOT_OPEN");
    }
    if (error?.code === "23505") throw new Error("MARKETPLACE_SELLER_ALREADY_REGISTERED_OR_SLUG_TAKEN");
    throw new Error("MARKETPLACE_SELLER_CREATE_FAILED");
  }
  return data as { seller: Record<string, unknown>; store: Record<string, unknown> };
}

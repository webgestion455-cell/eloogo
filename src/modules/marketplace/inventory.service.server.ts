import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

const reserveSchema = z.object({
  checkoutKey: z.string().min(16).max(160),
  variantId: z.string().uuid(),
  quantity: z.number().int().min(1).max(1000),
  ttlSeconds: z.number().int().min(60).max(1800).default(900),
});

function marketplaceAdminClient() {
  return import("@/integrations/supabase/client.server").then(({ supabaseAdmin }) =>
    supabaseAdmin as unknown as SupabaseClient<any>,
  );
}

/** Atomically reserves stock; the checkout key makes retries idempotent. */
export async function reserveMarketplaceInventory(input: z.input<typeof reserveSchema>) {
  const parsed = reserveSchema.parse(input);
  const db = await marketplaceAdminClient();
  const { data, error } = await db.rpc("mp_reserve_inventory", {
    p_checkout_key: parsed.checkoutKey,
    p_variant_id: parsed.variantId,
    p_quantity: parsed.quantity,
    p_ttl_seconds: parsed.ttlSeconds,
  });
  if (error || !data) {
    console.error("[marketplace/inventory] reservation failed", error);
    if (error?.message?.includes("marketplace_insufficient_stock")) {
      throw new Error("MARKETPLACE_INSUFFICIENT_STOCK");
    }
    throw new Error("MARKETPLACE_INVENTORY_RESERVATION_FAILED");
  }
  return data as { reservation_id: string; status: "reserved"; expires_at: string };
}

export async function finalizeMarketplaceInventoryReservation(
  reservationId: string,
  status: "released" | "committed" | "expired",
) {
  const parsedId = z.string().uuid().parse(reservationId);
  const parsedStatus = z.enum(["released", "committed", "expired"]).parse(status);
  const db = await marketplaceAdminClient();
  const { data, error } = await db.rpc("mp_release_inventory_reservation", {
    p_reservation_id: parsedId,
    p_final_status: parsedStatus,
  });
  if (error || data !== true) {
    console.error("[marketplace/inventory] reservation finalization failed", error);
    throw new Error("MARKETPLACE_INVENTORY_FINALIZATION_FAILED");
  }
  return true;
}

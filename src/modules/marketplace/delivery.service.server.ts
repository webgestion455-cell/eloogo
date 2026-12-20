/* eslint-disable @typescript-eslint/no-explicit-any */
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getMarketplaceOrder } from "./order-detail.service.server";
import { deriveDeliveryCode, safeEqual } from "./delivery-code";

type Db = SupabaseClient<any>;
export const CONTEST_WINDOW_HOURS = 72;

export function adminDb(): Promise<Db> {
  return import("@/integrations/supabase/client.server").then(
    ({ supabaseAdmin }) => supabaseAdmin as unknown as Db,
  );
}

export async function bearerUserId(
  request: Request,
  db: Db,
  required: boolean,
): Promise<string | null> {
  const token = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) {
    if (required) throw new Error("MARKETPLACE_AUTH_REQUIRED");
    return null;
  }
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user?.id) throw new Error("MARKETPLACE_AUTH_INVALID");
  return data.user.id;
}

export async function sellerAccountFor(userId: string, db: Db): Promise<{ id: string }> {
  const { data, error } = await db
    .from("mp_seller_accounts")
    .select("id,status,verification_status")
    .eq("owner_user_id", userId)
    .maybeSingle();
  if (error) throw new Error("MARKETPLACE_SELLER_LOOKUP_FAILED");
  if (!data || data.status !== "active" || data.verification_status !== "verified")
    throw new Error("MARKETPLACE_SELLER_NOT_VERIFIED");
  return { id: data.id as string };
}

/** Maps database exceptions raised by the delivery/dispute RPCs to stable API error codes. */
export function mapRpcError(message: string | undefined): Error {
  const text = message ?? "";
  const known = [
    "delivery_order_not_shipped",
    "delivery_open_dispute",
    "delivery_proof_missing",
    "delivery_contest_window_open",
    "dispute_order_not_eligible",
    "dispute_already_open",
    "dispute_not_found",
    "dispute_closed",
    "dispute_decision_note_required",
    "dispute_reason_invalid",
    "dispute_outcome_invalid",
    "seller_order_not_found",
  ];
  const hit = known.find((code) => text.includes(code));
  return new Error(
    hit ? `MARKETPLACE_${hit.toUpperCase()}` : "MARKETPLACE_DELIVERY_OPERATION_FAILED",
  );
}

function codeSecret(): string | null {
  const secret = process.env["MARKETPLACE_DELIVERY_CODE_SECRET"];
  return secret && secret.length >= 32 ? secret : null;
}

/** Buyer view: delivery codes, delivery proof state and disputes of every seller order. */
export async function getBuyerDeliveryState(request: Request, orderNumber: string) {
  const { order } = await getMarketplaceOrder(request, orderNumber);
  const db = await adminDb();
  const sellerOrders: any[] = order.seller_orders ?? [];
  const ids = sellerOrders.map((so) => so.id as string);
  if (ids.length === 0) return { codeConfigured: codeSecret() !== null, sellerOrders: [] };
  const [confirmations, codes, disputes] = await Promise.all([
    db
      .from("mp_delivery_confirmations")
      .select("seller_order_id,method,proof_at,contest_until,finalized_at,finalized_method")
      .in("seller_order_id", ids),
    db
      .from("mp_delivery_codes")
      .select("seller_order_id,consumed_at,locked_until")
      .in("seller_order_id", ids),
    db
      .from("mp_disputes")
      .select(
        "id,seller_order_id,reason_code,description,status,resolution_note,created_at,resolved_at,events:mp_dispute_events(id,actor_role,kind,message,evidence_url,created_at)",
      )
      .in("seller_order_id", ids)
      .order("created_at", { ascending: false }),
  ]);
  if (confirmations.error || codes.error || disputes.error)
    throw new Error("MARKETPLACE_DELIVERY_LOOKUP_FAILED");
  const secret = codeSecret();
  return {
    codeConfigured: secret !== null,
    sellerOrders: await Promise.all(
      sellerOrders.map(async (so) => {
        const consumed =
          (codes.data ?? []).find((c: any) => c.seller_order_id === so.id)?.consumed_at ?? null;
        const showCode =
          secret !== null && ["shipped", "in_transit"].includes(so.status) && !consumed;
        return {
          id: so.id as string,
          status: so.status as string,
          code: showCode ? await deriveDeliveryCode(secret, so.id) : null,
          confirmation:
            (confirmations.data ?? []).find((c: any) => c.seller_order_id === so.id) ?? null,
          disputes: (disputes.data ?? []).filter((d: any) => d.seller_order_id === so.id),
        };
      }),
    ),
  };
}

const confirmSchema = z.object({ sellerOrderId: z.string().uuid() });

/** The buyer confirms they received the parcel: immediate, reliable proof. */
export async function confirmReceipt(request: Request, orderNumber: string, input: unknown) {
  const { sellerOrderId } = confirmSchema.parse(input);
  const { order } = await getMarketplaceOrder(request, orderNumber);
  if (!(order.seller_orders ?? []).some((so: any) => so.id === sellerOrderId))
    throw new Error("MARKETPLACE_ORDER_FORBIDDEN");
  const db = await adminDb();
  const actor = await bearerUserId(request, db, false);
  const { data, error } = await db.rpc("mp_record_delivery_proof", {
    p_seller_order_id: sellerOrderId,
    p_method: "buyer_confirmation",
    p_actor: actor,
    p_contest_hours: CONTEST_WINDOW_HOURS,
  });
  if (error) throw mapRpcError(error.message);
  return data;
}

const verifySchema = z.object({
  sellerOrderId: z.string().uuid(),
  code: z.string().regex(/^\d{6}$/),
});

/** The seller (or its carrier, from the seller's account) enters the code given by the buyer. */
export async function verifyDeliveryCode(request: Request, input: unknown) {
  const v = verifySchema.parse(input);
  const db = await adminDb();
  const userId = (await bearerUserId(request, db, true)) as string;
  const seller = await sellerAccountFor(userId, db);
  const { data: so, error } = await db
    .from("mp_seller_orders")
    .select("id,status")
    .eq("id", v.sellerOrderId)
    .eq("seller_account_id", seller.id)
    .maybeSingle();
  if (error) throw new Error("MARKETPLACE_ORDER_LOOKUP_FAILED");
  if (!so) throw new Error("MARKETPLACE_ORDER_FORBIDDEN");
  if (!["shipped", "in_transit"].includes(so.status))
    throw new Error("MARKETPLACE_DELIVERY_ORDER_NOT_SHIPPED");
  const secret = codeSecret();
  if (!secret) throw new Error("MARKETPLACE_DELIVERY_CODE_NOT_CONFIGURED");
  const valid = safeEqual(v.code, await deriveDeliveryCode(secret, v.sellerOrderId));
  const { data: attempt, error: attemptError } = await db.rpc("mp_register_code_attempt", {
    p_seller_order_id: v.sellerOrderId,
    p_valid: valid,
    p_actor: userId,
  });
  if (attemptError) throw new Error("MARKETPLACE_DELIVERY_OPERATION_FAILED");
  const result = (attempt as any)?.result as string;
  if (result === "already_used") throw new Error("MARKETPLACE_DELIVERY_CODE_ALREADY_USED");
  if (result === "locked") throw new Error("MARKETPLACE_DELIVERY_CODE_LOCKED");
  if (result !== "ok") throw new Error("MARKETPLACE_DELIVERY_CODE_INVALID");
  const { data, error: proofError } = await db.rpc("mp_record_delivery_proof", {
    p_seller_order_id: v.sellerOrderId,
    p_method: "buyer_code",
    p_actor: userId,
    p_contest_hours: CONTEST_WINDOW_HOURS,
  });
  if (proofError) throw mapRpcError(proofError.message);
  return data;
}

/** The seller declares delivery without the code: starts the announced contest window only. */
export async function declareSellerDelivery(db: Db, sellerOrderId: string, userId: string) {
  const { data, error } = await db.rpc("mp_record_delivery_proof", {
    p_seller_order_id: sellerOrderId,
    p_method: "seller_declared",
    p_actor: userId,
    p_contest_hours: CONTEST_WINDOW_HOURS,
  });
  if (error) throw mapRpcError(error.message);
  return data as { status: string; contest_until?: string };
}

/** Called by the Worker cron: releases orders whose contest window ended without any dispute. */
export async function finalizeDueDeliveries(): Promise<number> {
  const db = await adminDb();
  const { data, error } = await db.rpc("mp_finalize_due_deliveries");
  if (error) throw new Error("MARKETPLACE_DELIVERY_FINALIZE_FAILED");
  return Number(data ?? 0);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
import { z } from "zod";
import { getMarketplaceOrder } from "./order-detail.service.server";
import { requireAdmin, executeMarketplaceAdminAction } from "./admin.service.server";
import { adminDb, bearerUserId, mapRpcError, sellerAccountFor } from "./delivery.service.server";

const REASONS = [
  "not_delivered",
  "not_as_described",
  "damaged",
  "incomplete",
  "seller_non_compliance",
  "no_receipt_confirmation",
  "abusive_claim",
] as const;
const ACTIVE = ["awaiting_seller", "awaiting_buyer", "under_review"];

const openSchema = z.object({
  role: z.enum(["buyer", "seller"]).default("buyer"),
  orderNumber: z.string().trim().min(3).max(80),
  sellerOrderId: z.string().uuid(),
  reasonCode: z.enum(REASONS),
  description: z.string().trim().min(10).max(2000),
});

export async function openDispute(request: Request, input: unknown) {
  const v = openSchema.parse(input);
  const db = await adminDb();
  let userId: string | null;
  if (v.role === "seller") {
    userId = await bearerUserId(request, db, true);
    const seller = await sellerAccountFor(userId as string, db);
    const { data } = await db
      .from("mp_seller_orders")
      .select("id")
      .eq("id", v.sellerOrderId)
      .eq("seller_account_id", seller.id)
      .maybeSingle();
    if (!data) throw new Error("MARKETPLACE_ORDER_FORBIDDEN");
  } else {
    const { order } = await getMarketplaceOrder(request, v.orderNumber);
    if (!(order.seller_orders ?? []).some((so: any) => so.id === v.sellerOrderId))
      throw new Error("MARKETPLACE_ORDER_FORBIDDEN");
    userId = await bearerUserId(request, db, false);
  }
  const { data, error } = await db.rpc("mp_open_dispute", {
    p_seller_order_id: v.sellerOrderId,
    p_role: v.role,
    p_user_id: userId,
    p_reason: v.reasonCode,
    p_description: v.description,
  });
  if (error) throw mapRpcError(error.message);
  return data;
}

const postSchema = z.object({
  role: z.enum(["buyer", "seller", "admin"]),
  orderNumber: z.string().trim().min(3).max(80).optional(),
  message: z.string().trim().min(1).max(4000),
  evidenceUrl: z
    .string()
    .trim()
    .url()
    .max(500)
    .regex(/^https:\/\//)
    .optional(),
  newStatus: z.enum(["awaiting_seller", "awaiting_buyer", "under_review"]).optional(),
});

export async function postDisputeMessage(request: Request, disputeId: string, input: unknown) {
  const v = postSchema.parse(input);
  const id = z.string().uuid().parse(disputeId);
  const db = await adminDb();
  const { data: dispute, error } = await db
    .from("mp_disputes")
    .select("id,order_id,seller_order_id,status")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("MARKETPLACE_DISPUTE_LOOKUP_FAILED");
  if (!dispute) throw new Error("MARKETPLACE_DISPUTE_NOT_FOUND");
  let userId: string | null;
  if (v.role === "admin") {
    userId = (await requireAdmin(request, db)) as unknown as string;
  } else if (v.role === "seller") {
    userId = await bearerUserId(request, db, true);
    const seller = await sellerAccountFor(userId as string, db);
    const { data } = await db
      .from("mp_seller_orders")
      .select("id")
      .eq("id", dispute.seller_order_id)
      .eq("seller_account_id", seller.id)
      .maybeSingle();
    if (!data) throw new Error("MARKETPLACE_ORDER_FORBIDDEN");
  } else {
    if (!v.orderNumber) throw new Error("MARKETPLACE_ORDER_ACCESS_REQUIRED");
    const { order } = await getMarketplaceOrder(request, v.orderNumber);
    if (order.id !== dispute.order_id) throw new Error("MARKETPLACE_ORDER_FORBIDDEN");
    userId = await bearerUserId(request, db, false);
  }
  const { data, error: rpcError } = await db.rpc("mp_post_dispute_event", {
    p_dispute_id: id,
    p_role: v.role,
    p_user_id: userId,
    p_kind: v.evidenceUrl ? "evidence" : "message",
    p_message: v.message,
    p_evidence_url: v.evidenceUrl ?? null,
    p_new_status: v.role === "admin" ? (v.newStatus ?? null) : null,
  });
  if (rpcError) throw mapRpcError(rpcError.message);
  return data;
}

/** Seller view: disputes on the seller's own orders. */
export async function listSellerDisputes(request: Request) {
  const db = await adminDb();
  const userId = (await bearerUserId(request, db, true)) as string;
  const seller = await sellerAccountFor(userId, db);
  const { data: orders, error } = await db
    .from("mp_seller_orders")
    .select("id")
    .eq("seller_account_id", seller.id)
    .limit(500);
  if (error) throw new Error("MARKETPLACE_DISPUTE_LOOKUP_FAILED");
  const ids = (orders ?? []).map((o: any) => o.id);
  if (ids.length === 0) return { disputes: [] };
  const { data, error: de } = await db
    .from("mp_disputes")
    .select(
      "id,seller_order_id,reason_code,description,status,resolution_note,created_at,order:mp_orders(order_number),events:mp_dispute_events(id,actor_role,kind,message,evidence_url,created_at)",
    )
    .in("seller_order_id", ids)
    .order("created_at", { ascending: false });
  if (de) throw new Error("MARKETPLACE_DISPUTE_LOOKUP_FAILED");
  return { disputes: data ?? [] };
}

/** Admin dispute center: queue + real figures (held funds come from the immutable ledger). */
export async function getAdminDisputeCenter(request: Request) {
  const db = await adminDb();
  await requireAdmin(request, db);
  const [disputes, pendingWindow, held] = await Promise.all([
    db
      .from("mp_disputes")
      .select(
        "id,order_id,seller_order_id,opened_by_role,reason_code,description,status,resolution_note,created_at,resolved_at,order:mp_orders(order_number,buyer_email,currency,grand_total_minor),events:mp_dispute_events(id,actor_role,kind,message,evidence_url,created_at)",
      )
      .order("created_at", { ascending: false })
      .limit(100),
    db
      .from("mp_delivery_confirmations")
      .select("seller_order_id,method,contest_until", { count: "exact" })
      .is("finalized_at", null),
    db
      .from("mp_ledger_entries")
      .select("direction,amount_minor,currency,so:mp_seller_orders!inner(status)")
      .eq("account_kind", "seller_payable")
      .in("so.status", ["paid", "confirmed", "preparing", "shipped", "in_transit", "disputed"])
      .limit(5000),
  ]);
  if (disputes.error || pendingWindow.error || held.error)
    throw new Error("MARKETPLACE_ADMIN_DATA_FAILED");
  const heldByCurrency = new Map<string, bigint>();
  for (const row of held.data ?? []) {
    const currency = String(row.currency ?? "XOF");
    const delta = (row.direction === "credit" ? 1n : -1n) * BigInt(row.amount_minor as number | string);
    heldByCurrency.set(currency, (heldByCurrency.get(currency) ?? 0n) + delta);
  }
  const list = disputes.data ?? [];
  return {
    summary: {
      activeDisputes: list.filter((d: any) => ACTIVE.includes(d.status)).length,
      awaitingContestWindow: pendingWindow.count ?? 0,
      heldFundsByCurrency: Object.fromEntries(
        [...heldByCurrency.entries()].map(([currency, amount]) => [currency, amount.toString()]),
      ),
    },
    disputes: list,
  };
}

const resolveSchema = z.object({
  outcome: z.enum(["release", "refund"]),
  note: z.string().trim().min(20).max(2000),
});
const RETURN_REASON: Record<string, string> = {
  not_delivered: "not_received",
  no_receipt_confirmation: "not_received",
  damaged: "damaged",
  not_as_described: "not_as_described",
  incomplete: "other",
  seller_non_compliance: "other",
  abusive_claim: "other",
};

export async function resolveDispute(request: Request, disputeId: string, input: unknown) {
  const v = resolveSchema.parse(input);
  const id = z.string().uuid().parse(disputeId);
  const db = await adminDb();
  const adminId = (await requireAdmin(request, db)) as unknown as string;
  const { data: dispute, error } = await db
    .from("mp_disputes")
    .select("id,order_id,seller_order_id,reason_code,description,status")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("MARKETPLACE_DISPUTE_LOOKUP_FAILED");
  if (!dispute) throw new Error("MARKETPLACE_DISPUTE_NOT_FOUND");
  if (!ACTIVE.includes(dispute.status)) throw new Error("MARKETPLACE_DISPUTE_CLOSED");

  if (v.outcome === "refund") {
    // Refunds go through the existing, payment-verified return/refund flow, item by item.
    const [items, returns, order] = await Promise.all([
      db
        .from("mp_order_items")
        .select("id,quantity")
        .eq("seller_order_id", dispute.seller_order_id),
      db
        .from("mp_return_requests")
        .select("id,order_item_id,status")
        .eq("seller_order_id", dispute.seller_order_id),
      db.from("mp_orders").select("buyer_user_id").eq("id", dispute.order_id).maybeSingle(),
    ]);
    if (items.error || returns.error || order.error || !order.data)
      throw new Error("MARKETPLACE_DISPUTE_LOOKUP_FAILED");
    for (const item of items.data ?? []) {
      const existing = (returns.data ?? []).filter((r: any) => r.order_item_id === item.id);
      if (
        existing.some((r: any) =>
          ["approved", "item_shipped", "received", "refund_pending", "refunded"].includes(r.status),
        )
      )
        continue;
      let returnId = existing.find((r: any) => r.status === "requested")?.id as string | undefined;
      if (!returnId) {
        const created = await db
          .from("mp_return_requests")
          .insert({
            order_id: dispute.order_id,
            seller_order_id: dispute.seller_order_id,
            order_item_id: item.id,
            buyer_user_id: order.data.buyer_user_id,
            reason_code: RETURN_REASON[dispute.reason_code] ?? "other",
            buyer_message: `Litige ${dispute.id} : ${String(dispute.description).slice(0, 900)}`,
            status: "requested",
            requested_quantity: item.quantity,
          })
          .select("id")
          .single();
        if (created.error || !created.data) throw new Error("MARKETPLACE_DISPUTE_REFUND_FAILED");
        returnId = created.data.id as string;
      }
      await executeMarketplaceAdminAction(request, {
        action: "return_review",
        returnId,
        status: "approved",
        resolution: "refund",
        reason: v.note.slice(0, 1000),
      });
    }
  }
  const { data, error: rpcError } = await db.rpc("mp_resolve_dispute", {
    p_dispute_id: id,
    p_admin_id: adminId,
    p_outcome: v.outcome,
    p_note: v.note,
  });
  if (rpcError) throw mapRpcError(rpcError.message);
  return data;
}

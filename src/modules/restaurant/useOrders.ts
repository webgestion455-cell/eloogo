import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { db } from "@/lib/db";
import { resolveOrderPaymentFlow } from "@/modules/orders/payment-flow";

export type Order = {
  id: string;
  number: number;
  type: "dine_in" | "takeaway" | "delivery";
  status: string;
  customer_name: string;
  customer_phone: string;
  table_label?: string;
  items: { name: string; qty: number; price: number; image_url?: string | null; image?: string | null }[];
  subtotal: number;
  delivery_fee: number;
  discount: number;
  total: number;
  notes?: string;
  delivery_address?: string;
  dest_lat?: number;
  dest_lng?: number;
  driver_id?: string;
  driver_lat?: number;
  driver_lng?: number;
  driver_path: [number, number][];
  driver_updated_at?: string;
  tracking_token: string;
  created_at: string;
  payment_method?: string;
  payment_status?: string;
  payment_mode?: string;
  payment_flow?: "cash" | "manual" | "online";
  payment_reference?: string;
};

/** Live orders for a tenant: realtime changes (RLS-filtered) refresh the cache. */
export function useOrders(tenantId: string, statuses?: string[], includeUnpaidOnline = false) {
  const qc = useQueryClient();
  const key = ["orders", tenantId, statuses?.join(",") ?? "all", includeUnpaidOnline ? "with-unpaid" : "paid-only"];

  useEffect(() => {
    const ch = supabase
      .channel(`orders-${tenantId}-${key[2]}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `tenant_id=eq.${tenantId}` }, () => {
        qc.invalidateQueries({ queryKey: ["orders", tenantId] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  return useQuery({
    queryKey: key,
    meta: { liveUpdates: true },
    queryFn: async () => {
      let q = db.from("orders").select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(200);
      if (statuses) q = q.in("status", statuses);
      const { data, error } = await q;
      if (error) throw error;
      const list = (data ?? []) as Order[];

      if (includeUnpaidOnline) return list;

      // FILTRAGE ÉTIE-SÉCURISÉ :
      // 1. Les commandes en espèces ou virement arrivent directement au dashboard
      // 2. Les commandes Mobile Money et Carte bancaire N'ARRIVENT que si payment_status === 'paid' !
      return list.filter((o) => {
        // Les annulations doivent rester consultables dans l'onglet « Annulées »,
        // même si le paiement en ligne n'a jamais été confirmé.
        if (o.status === "cancelled") return true;
        const flow = resolveOrderPaymentFlow(o);
        if (flow === "cash") return true;
        return o.payment_status === "paid";
      });
    },
  });
}

export const NEXT_STATUS: Record<string, Record<string, string | undefined>> = {
  dine_in: { received: "preparing", preparing: "ready", ready: "completed" },
  takeaway: { received: "preparing", preparing: "ready", ready: "completed" },
  delivery: { received: "preparing", preparing: "ready", ready: "out_for_delivery", out_for_delivery: "delivered" },
};

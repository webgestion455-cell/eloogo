import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { db } from "@/lib/db";

export type Order = {
  id: string; number: number; type: "dine_in" | "takeaway" | "delivery"; status: string; customer_name: string; customer_phone: string;
  table_label?: string; items: { name: string; qty: number; price: number }[]; subtotal: number; delivery_fee: number; discount: number; total: number;
  notes?: string; delivery_address?: string; dest_lat?: number; dest_lng?: number; driver_id?: string; driver_lat?: number; driver_lng?: number;
  driver_path: [number, number][]; driver_updated_at?: string; tracking_token: string; created_at: string;
};

/** Live orders for a tenant: realtime changes (RLS-filtered) refresh the cache. */
export function useOrders(tenantId: string, statuses?: string[]) {
  const qc = useQueryClient();
  const key = ["orders", tenantId, statuses?.join(",") ?? "all"];
  useEffect(() => {
    const ch = supabase
      .channel(`orders-${tenantId}-${key[2]}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `tenant_id=eq.${tenantId}` }, () => {
        qc.invalidateQueries({ queryKey: ["orders", tenantId] });
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);
  return useQuery({
    queryKey: key,
    queryFn: async () => {
      let q = db.from("orders").select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(200);
      if (statuses) q = q.in("status", statuses);
      const { data, error } = await q;
      if (error) throw error;
      return data as Order[];
    },
  });
}

export const NEXT_STATUS: Record<string, Record<string, string | undefined>> = {
  dine_in: { received: "preparing", preparing: "ready", ready: "completed" },
  takeaway: { received: "preparing", preparing: "ready", ready: "completed" },
  delivery: { received: "preparing", preparing: "ready", ready: "out_for_delivery", out_for_delivery: "delivered" },
};

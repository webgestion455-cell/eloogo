import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const inputSchema = z.object({
  search: z.string().trim().max(100).optional().default(""),
  category: z.string().trim().max(80).optional().default(""),
  offset: z.number().int().min(0).max(10000).optional().default(0),
});

export const getMarketplaceCatalog = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: products, error } = await (supabaseAdmin as any).rpc("get_marketplace_catalog", {
      p_search: data.search || null,
      p_category: data.category || null,
      p_limit: 60,
      p_offset: data.offset,
    });
    if (error) {
      console.error("Marketplace catalogue lookup failed:", error);
      throw new Error("marketplace_catalog_unavailable");
    }
    return (products ?? []).map((item: Record<string, unknown>) => ({
      id: String(item.product_id),
      tenantId: item.tenant_id == null ? null : String(item.tenant_id),
      sellerId: item.seller_id == null ? null : String(item.seller_id),
      sourceType: String(item.source_type ?? "eloogo"),
      tenantName: String(item.tenant_name ?? "Boutique ElooGo"),
      tenantSlug: String(item.tenant_slug ?? ""),
      title: String(item.title ?? "Produit"),
      amount: item.amount == null ? null : Number(item.amount),
      currency: String(item.currency ?? "XOF"),
      category: String(item.category ?? ""),
      image: (() => { const raw = typeof item.image_url === "string" ? item.image_url.trim() : ""; const tenantId = String(item.tenant_id ?? ""); return raw.startsWith("https://") ? raw : raw.startsWith("/api/public/media/") ? "https://eloogo.app" + raw : tenantId && raw.startsWith(tenantId + "/") ? "https://eloogo.app/api/public/media/" + raw : ""; })(),
      description: String(item.description ?? ""),
      createdAt: String(item.created_at ?? ""),
    }));
  });

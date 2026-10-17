import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Fetch a single public product when it is missing from the storefront RPC's
 * catalogue window. Never exposes private records or products from another tenant.
 */
export const getPublicProduct = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({
    slug: z.string().trim().min(1).max(60),
    productId: z.string().trim().min(1).max(200),
  }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const slug = data.slug.toLowerCase();

    const { data: tenant, error: tenantError } = await supabaseAdmin
      .from("tenants")
      .select("id, status")
      .eq("slug", slug)
      .maybeSingle();

    if (tenantError) {
      console.error("getPublicProduct tenant lookup:", tenantError);
      throw new Error("public_product_unavailable");
    }
    if (!tenant || tenant.status !== "active") return null;

    const { data: publishedSite, error: siteError } = await supabaseAdmin
      .from("sites")
      .select("tenant_id")
      .eq("tenant_id", tenant.id)
      .not("published", "is", null)
      .maybeSingle();

    if (siteError) {
      console.error("getPublicProduct published site lookup:", siteError);
      throw new Error("public_product_unavailable");
    }
    if (!publishedSite) return null;

    const { data: record, error: recordError } = await supabaseAdmin
      .from("records")
      .select("id, kind, title, status, amount, data")
      .eq("tenant_id", tenant.id)
      .eq("id", data.productId)
      .eq("kind", "product")
      .eq("is_public", true)
      .maybeSingle();

    if (recordError) {
      console.error("getPublicProduct record lookup:", recordError);
      throw new Error("public_product_unavailable");
    }
    if (!record) return null;

    const rawData = record.data && typeof record.data === "object" && !Array.isArray(record.data)
      ? record.data as Record<string, unknown>
      : {};
    const publicData = Object.fromEntries(
      Object.entries(rawData).filter(([key]) => key !== "internal"),
    );

    return {
      id: String(record.id),
      kind: "product" as const,
      title: String(record.title ?? ""),
      status: record.status == null ? null : String(record.status),
      amount: record.amount == null ? null : Number(record.amount),
      data: publicData,
    };
  });

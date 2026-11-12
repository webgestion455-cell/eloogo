import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/** Resolve only a published public room/service belonging to the requested tenant. */
export const getPublicSocialRecord = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({
    slug: z.string().trim().min(1).max(60),
    recordId: z.string().uuid(),
    kind: z.enum(["room", "service"]),
  }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const slug = data.slug.toLowerCase();
    const { data: tenant, error: tenantError } = await supabaseAdmin
      .from("tenants").select("id,slug,name,sector,currency,status").eq("slug", slug).maybeSingle();
    if (tenantError) throw new Error("public_social_record_unavailable");
    const expectedSector = data.kind === "room" ? "hotel" : "clinic";
    if (!tenant || tenant.status !== "active" || tenant.sector !== expectedSector) return null;
    const { data: publishedSite, error: siteError } = await supabaseAdmin
      .from("sites").select("tenant_id").eq("tenant_id", tenant.id).not("published", "is", null).maybeSingle();
    if (siteError) throw new Error("public_social_record_unavailable");
    if (!publishedSite) return null;
    const { data: record, error: recordError } = await supabaseAdmin
      .from("records").select("id,kind,title,status,amount,data,is_public")
      .eq("tenant_id", tenant.id).eq("id", data.recordId).eq("kind", data.kind).eq("is_public", true).maybeSingle();
    if (recordError) throw new Error("public_social_record_unavailable");
    if (!record || ["archived", "inactive", "unavailable"].includes(String(record.status || "").toLowerCase())) return null;
    if (data.kind === "room" && String(record.status || "").toLowerCase() !== "disponible") return null;
    const raw = record.data && typeof record.data === "object" && !Array.isArray(record.data)
      ? record.data as Record<string, unknown> : {};
    const publicData = Object.fromEntries(Object.entries(raw).filter(([key]) => key !== "internal"));
    return {
      tenant: { id: tenant.id, slug: tenant.slug, name: tenant.name, sector: tenant.sector, currency: tenant.currency },
      record: { id: String(record.id), kind: data.kind, title: String(record.title ?? ""), status: record.status, amount: record.amount == null ? null : Number(record.amount), data: publicData },
    };
  });

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const EXT = ["jpg", "jpeg", "png", "webp", "gif", "svg", "avif"];

/** Gives a member a one-time signed upload URL in media/<tenant>/..., creating the private bucket if missing. */
export const createMediaUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), ext: z.string().toLowerCase().refine((e) => EXT.includes(e)) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: member } = await context.supabase.rpc("is_tenant_member", { _tenant: data.tenantId });
    if (!member) throw new Error("forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: bucket } = await supabaseAdmin.storage.getBucket("media");
    if (!bucket) await supabaseAdmin.storage.createBucket("media", { public: false, fileSizeLimit: 5 * 1024 * 1024 });
    const path = `${data.tenantId}/${crypto.randomUUID()}.${data.ext === "jpeg" ? "jpg" : data.ext}`;
    const { data: signed, error } = await supabaseAdmin.storage.from("media").createSignedUploadUrl(path);
    if (error || !signed) { console.error("signed upload", error); throw new Error("upload_unavailable"); }
    return { path, token: signed.token };
  });


/**
 * Resolve private media into short-lived preview URLs for an authenticated tenant member.
 * These URLs are used only by the editor and draft preview; published pages keep using
 * the publication-gated /api/public/media proxy.
 */
export const createMediaPreviewUrls = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    tenantId: z.string().uuid(),
    paths: z.array(z.string().min(1).max(160)).max(120),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: member } = await context.supabase.rpc("is_tenant_member", { _tenant: data.tenantId });
    if (!member) throw new Error("forbidden");

    const prefix = `${data.tenantId}/`;
    const uniquePaths = [...new Set(data.paths)];
    if (uniquePaths.some((path) => { const [folder, file, extra] = path.split("/"); return folder !== data.tenantId || Boolean(extra) || !/^[a-zA-Z0-9_.-]{1,120}$/.test(file ?? ""); })) {
      throw new Error("invalid_media_path");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const urls: Record<string, string> = {};
    await Promise.all(uniquePaths.map(async (path) => {
      const { data: signed, error } = await supabaseAdmin.storage.from("media").createSignedUrl(path, 3600);
      if (!error && signed?.signedUrl) urls[path] = signed.signedUrl;
    }));
    return { urls };
  });

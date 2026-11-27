import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const EXT = ["jpg", "jpeg", "png", "webp", "gif", "svg", "avif", "mp4", "m4v", "mov", "webm", "mkv", "avi", "3gp", "3g2", "mpeg", "mpg", "mpe", "ts", "mts", "m2ts", "ogv", "ogg", "wmv", "flv", "vob"];

/** Gives a member a one-time signed upload URL in media/<tenant>/..., creating the private bucket if missing. */
export const createMediaUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), ext: z.string().toLowerCase().refine((e) => EXT.includes(e)) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: member } = await context.supabase.rpc("is_tenant_member", { _tenant: data.tenantId });
    if (!member) throw new Error("forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: bucket } = await supabaseAdmin.storage.getBucket("media");
    const mediaOptions = {
      fileSizeLimit: 50 * 1024 * 1024,
      allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml", "image/avif", "video/*", "application/octet-stream"],
    };
    if (!bucket) {
      const { error: createError } = await supabaseAdmin.storage.createBucket("media", { public: false, ...mediaOptions });
      if (createError) throw new Error("upload_unavailable");
    } else if (
      Number(bucket.file_size_limit ?? 0) < mediaOptions.fileSizeLimit ||
      !Array.isArray(bucket.allowed_mime_types) ||
      !bucket.allowed_mime_types.includes("video/*")
    ) {
      const { error: updateError } = await supabaseAdmin.storage.updateBucket("media", mediaOptions);
      if (updateError) throw new Error("upload_unavailable");
    }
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

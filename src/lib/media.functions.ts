import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const EXT = ["jpg", "jpeg", "png", "webp", "gif", "svg", "avif", "mp4", "mov", "webm"];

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
      fileSizeLimit: 64 * 1024 * 1024,
      allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml", "image/avif", "video/mp4", "video/quicktime", "video/webm"],
    };
    if (!bucket) {
      const { error: createError } = await supabaseAdmin.storage.createBucket("media", { public: false, ...mediaOptions });
      if (createError) throw new Error("upload_unavailable");
    } else if (
      Number(bucket.file_size_limit ?? 0) < mediaOptions.fileSizeLimit ||
      !Array.isArray(bucket.allowed_mime_types) ||
      !["video/mp4", "video/quicktime", "video/webm"].every((type) => bucket.allowed_mime_types.includes(type))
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


const STREAM_API = "https://api.cloudflare.com/client/v4";
const MAX_STREAM_SOURCE_BYTES = 180 * 1024 * 1024;
const MAX_FINAL_VIDEO_BYTES = 64 * 1024 * 1024;

async function streamRequest(path: string, method: "GET" | "POST" | "DELETE" = "GET", body?: unknown) {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_STREAM_API_TOKEN;
  if (!accountId || !token) throw new Error("La conversion vidéo n'est pas configurée sur le serveur.");
  const response = await fetch(`${STREAM_API}/accounts/${accountId}/stream${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const payload = await response.json().catch(() => null) as { success?: boolean; result?: any; errors?: Array<{ message?: string; code?: number }> } | null;
  if (!response.ok || !payload?.success) {
    const message = payload?.errors?.[0]?.message || `Cloudflare Stream a répondu HTTP ${response.status}.`;
    if (/storage capacity exceeded|allocated 0 minutes/i.test(message)) {
      throw new Error("Cloudflare Stream n'a aucune capacité de stockage disponible. Une capacité Stream doit être activée avant de convertir des vidéos.");
    }
    throw new Error(message);
  }
  return payload.result;
}

/** Creates a short-lived, tenant-bound Stream upload. Stream is only a temporary transcoder. */
export const createVideoConversionUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    tenantId: z.string().uuid(),
    fileSize: z.number().int().positive().max(MAX_STREAM_SOURCE_BYTES),
    fileName: z.string().min(1).max(180),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: member } = await context.supabase.rpc("is_tenant_member", { _tenant: data.tenantId });
    if (!member) throw new Error("forbidden");
    const scheduledDeletion = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const result = await streamRequest("/direct_upload", "POST", {
      maxDurationSeconds: 600,
      maxSizeBytes: MAX_STREAM_SOURCE_BYTES,
      creator: data.tenantId,
      scheduledDeletion,
      meta: { name: data.fileName.slice(0, 120), tenantId: data.tenantId, purpose: "eloogo-temporary-transcode" },
    });
    if (!result?.uid || !result?.uploadURL) throw new Error("Cloudflare n'a pas fourni de lien d'envoi vidéo.");
    return { uid: String(result.uid), uploadURL: String(result.uploadURL) };
  });

/** Polls Stream, downloads its H.264 MP4 rendition, stores it in ElooGo, then deletes the temporary Stream asset. */
export const finalizeVideoConversion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), uid: z.string().regex(/^[a-f0-9]{32}$/i) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: member } = await context.supabase.rpc("is_tenant_member", { _tenant: data.tenantId });
    if (!member) throw new Error("forbidden");
    const video = await streamRequest(`/${data.uid}`);
    if (video?.creator !== data.tenantId || video?.meta?.tenantId !== data.tenantId) throw new Error("Cette vidéo temporaire n'appartient pas à cet espace ElooGo.");
    if (video?.status?.state === "error") {
      await streamRequest(`/${data.uid}`, "DELETE").catch(() => null);
      throw new Error("Cloudflare n'a pas pu encoder cette vidéo. Essayez un fichier MP4, MOV ou WebM.");
    }
    if (video?.status?.state !== "ready" || video?.readyToStream !== true) {
      return { status: "processing" as const };
    }

    let download = await streamRequest(`/${data.uid}/downloads`);
    if (!download?.default) {
      download = await streamRequest(`/${data.uid}/downloads`, "POST");
    }
    if (download?.default?.status !== "ready" || !download?.default?.url) {
      return { status: "processing" as const };
    }

    const response = await fetch(String(download.default.url));
    if (!response.ok) throw new Error("Le MP4 optimisé n'est pas encore téléchargeable.");
    const declaredSize = Number(response.headers.get("content-length") || 0);
    if (declaredSize > MAX_FINAL_VIDEO_BYTES) {
      await streamRequest(`/${data.uid}`, "DELETE").catch(() => null);
      throw new Error("La vidéo optimisée dépasse la limite de 64 Mo. Raccourcissez la vidéo puis réessayez.");
    }
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_FINAL_VIDEO_BYTES) {
      await streamRequest(`/${data.uid}`, "DELETE").catch(() => null);
      throw new Error("La vidéo optimisée dépasse la limite de stockage ElooGo (64 Mo).");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const path = `${data.tenantId}/${crypto.randomUUID()}.mp4`;
    const { error } = await supabaseAdmin.storage.from("media").upload(path, new Blob([bytes], { type: "video/mp4" }), {
      contentType: "video/mp4", cacheControl: "31536000", upsert: false,
    });
    if (error) throw new Error("Impossible d'enregistrer le MP4 optimisé dans le stockage ElooGo.");
    await streamRequest(`/${data.uid}`, "DELETE").catch((error) => console.error("[ElooGo] temporary Stream cleanup failed", error));
    return { status: "complete" as const, path };
  });


export const cancelVideoConversion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tenantId: z.string().uuid(), uid: z.string().regex(/^[a-f0-9]{32}$/i) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: member } = await context.supabase.rpc("is_tenant_member", { _tenant: data.tenantId });
    if (!member) throw new Error("forbidden");
    const video = await streamRequest(`/${data.uid}`);
    if (video?.creator !== data.tenantId || video?.meta?.tenantId !== data.tenantId) throw new Error("forbidden");
    await streamRequest(`/${data.uid}`, "DELETE");
    return { cancelled: true };
  });

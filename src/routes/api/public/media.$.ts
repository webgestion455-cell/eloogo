import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { videoMimeTypeForFile } from "@/lib/video-mime";

// Serve only media that is referenced by a currently published public asset.
// The bucket itself remains private; the service key is server-only.
export const Route = createFileRoute("/api/public/media/$")({
  server: {
    handlers: {
      GET: async ({ params, request }) => servePublishedMedia(params._splat ?? "", request),
      HEAD: async ({ params, request }) => servePublishedMedia(params._splat ?? "", request),
    },
  },
});

async function servePublishedMedia(path: string, request: Request): Promise<Response> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[\w.-]{1,120}$/i.test(path)) {
    return new Response("Not found", { status: 404 });
  }

  const { data: published, error: visibilityError } = await db.rpc("is_published_media", { p_path: path });
  if (visibilityError || !published) return new Response("Not found", { status: 404 });

  const extension = path.split("/").pop()?.split(".").pop()?.toLowerCase() ?? "";
  const videoType = videoMimeTypeForFile(path);
  if (videoType.startsWith("video/")) {
    // Proxy the signed object instead of redirecting. This lets ElooGo set a
    // trustworthy MIME type from the filename (some Android pickers upload
    // video/mp4 as application/octet-stream) while preserving byte-range
    // requests used by HTML5 players for seeking and progressive playback.
    const { data: signed, error } = await db.storage.from("media").createSignedUrl(path, 3600);
    if (error || !signed?.signedUrl) return new Response("Not found", { status: 404 });

    const range = request.headers.get("range");
    const ifRange = request.headers.get("if-range");
    const upstream = await fetch(signed.signedUrl, {
      method: request.method,
      headers: {
        ...(range ? { range } : {}),
        ...(ifRange ? { "if-range": ifRange } : {}),
      },
    });
    if (!upstream.ok && upstream.status !== 206 && upstream.status !== 416) {
      return new Response(upstream.status === 404 ? "Not found" : "Media unavailable", {
        status: upstream.status === 404 ? 404 : 502,
        headers: { "cache-control": "no-store" },
      });
    }

    const headers = new Headers({
      "content-type": videoType,
      "content-disposition": "inline",
      "accept-ranges": "bytes",
      "cache-control": "private, max-age=60",
      "x-content-type-options": "nosniff",
      "cross-origin-resource-policy": "cross-origin",
      "vary": "Range",
    });
    for (const name of ["content-length", "content-range", "etag", "last-modified"]) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(request.method === "HEAD" ? null : upstream.body, {
      status: upstream.status,
      headers,
    });
  }

  const imageTypes: Record<string, string> = {
    jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
    webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", avif: "image/avif",
  };
  if (!imageTypes[extension]) return new Response("Unsupported media type", { status: 415 });

  const requestUrl = new URL(request.url);
  const requestedWidth = Number(requestUrl.searchParams.get("w") ?? 960);
  const width = Number.isFinite(requestedWidth) ? Math.max(96, Math.min(2000, Math.round(requestedWidth))) : 960;
  const requestedQuality = Number(requestUrl.searchParams.get("q") ?? 78);
  const quality = Number.isFinite(requestedQuality) ? Math.max(45, Math.min(88, Math.round(requestedQuality))) : 78;
  const transformable = ["jpg", "jpeg", "png", "webp", "avif"].includes(extension);
  let data: Blob | null = null;
  let transformed = false;

  if (transformable) {
    const optimized = await db.storage.from("media").download(path, {
      transform: { width, quality, resize: "contain" },
    });
    if (!optimized.error && optimized.data) {
      data = optimized.data;
      transformed = true;
    }
  }

  // Transformations are optional on some Supabase plans. Never break a public page if unavailable.
  if (!data) {
    const original = await db.storage.from("media").download(path);
    if (original.error || !original.data) return new Response("Not found", { status: 404 });
    data = original.data;
  }

  const contentType = transformed && data.type.startsWith("image/")
    ? data.type
    : imageTypes[extension];
  return new Response(data, {
    headers: {
      "content-type": contentType,
      "content-disposition": "inline",
      "cache-control": "public, max-age=31536000, s-maxage=31536000, immutable",
      "x-content-type-options": "nosniff",
      "cross-origin-resource-policy": "cross-origin",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}

import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

// Serve only media that is referenced by a currently published public asset.
// The bucket itself remains private; the service key is server-only.
export const Route = createFileRoute("/api/public/media/$")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const path = params._splat ?? "";
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[\w.-]{1,120}$/i.test(path)) {
          return new Response("Not found", { status: 404 });
        }

        const { data: published, error: visibilityError } = await db.rpc("is_published_media", { p_path: path });
        if (visibilityError || !published) return new Response("Not found", { status: 404 });

        const { data, error } = await db.storage.from("media").download(path);
        if (error || !data) return new Response("Not found", { status: 404 });

        const extension = path.split(".").pop()?.toLowerCase();
        const imageTypes: Record<string, string> = {
          jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
          webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", avif: "image/avif",
        };
        const contentType = imageTypes[extension ?? ""];
        if (!contentType) return new Response("Unsupported media type", { status: 415 });

        return new Response(data, {
          headers: {
            "content-type": contentType,
            "content-disposition": "inline",
            "cache-control": "public, max-age=86400, immutable",
            "x-content-type-options": "nosniff",
            "cross-origin-resource-policy": "cross-origin",
            "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
          },
        });
      },
    },
  },
});

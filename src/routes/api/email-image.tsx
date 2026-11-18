import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

const allowedPath = /^[0-9a-f-]{36}\/(?:tenant-email\/)?[A-Za-z0-9._-]{1,180}$/i;
const allowedMime = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);

export const Route = createFileRoute("/api/email-image")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const path = new URL(request.url).searchParams.get("path") || "";
        if (!allowedPath.test(path)) return new Response("Not found", { status: 404 });
        const { data, error } = await db.storage.from("eloogo-agent-avatars").download(path);
        if (error || !data || data.size < 1 || data.size > 4 * 1024 * 1024) {
          return new Response("Not found", { status: 404, headers: { "Cache-Control": "public, max-age=60" } });
        }
        const contentType = data.type.split(";")[0].trim().toLowerCase();
        if (!allowedMime.has(contentType)) return new Response("Unsupported image", { status: 415 });
        return new Response(data, {
          headers: {
            "Content-Type": contentType,
            "Content-Length": String(data.size),
            "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});

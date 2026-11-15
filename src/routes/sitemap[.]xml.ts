import { createFileRoute } from "@tanstack/react-router";
import { listPublicSlugs } from "@/lib/public-site.functions";

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const origin = new URL(request.url).origin;
        const slugs = await listPublicSlugs();
        const urls = [...["/", "/fonctionnalites", "/secteurs", "/tarifs", "/securite", "/a-propos", "/equipe", "/accompagnement-international", "/contact", "/privacy", "/terms"].map((p) => `<url><loc>${origin}${p}</loc></url>`), ...slugs.map((s) => `<url><loc>${origin}/s/${s.slug}</loc><lastmod>${new Date(s.published_at).toISOString()}</lastmod></url>`)];
        return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("")}</urlset>`, {
          headers: { "Content-Type": "application/xml", "Cache-Control": "public, max-age=3600" },
        });
      },
    },
  },
});

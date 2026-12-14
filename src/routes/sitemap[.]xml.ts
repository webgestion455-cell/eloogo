import { createFileRoute } from "@tanstack/react-router";
import { listPublicSlugs } from "@/lib/public-site.functions";

const CANONICAL_ORIGIN = "https://eloogo.app";
const STATIC_PUBLIC_PATHS = [
  "/",
  "/fonctionnalites",
  "/secteurs",
  "/tarifs",
  "/securite",
  "/contact",
  "/privacy",
  "/terms",
  "/marketplace",
] as const;

const XML_ENTITIES: Record<string, string> = {
  "<": "&lt;",
  ">": "&gt;",
  "&": "&amp;",
  "'": "&apos;",
  '"': "&quot;",
};

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (character) => XML_ENTITIES[character] ?? character);
}

function publicSiteUrl(slug: string): string | null {
  // Keep generated URLs within the public tenant-site route. Never trust raw
  // database values as XML or as arbitrary URL path segments.
  if (!/^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/i.test(slug)) return null;
  return `${CANONICAL_ORIGIN}/s/${encodeURIComponent(slug)}`;
}

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        let publicSlugs: { slug: string; published_at: string }[] = [];
        try {
          publicSlugs = await listPublicSlugs();
        } catch (error) {
          // Keep the canonical static sitemap available if the tenant listing
          // service is temporarily unavailable; never emit a partial 500 XML.
          console.error("[sitemap] Public tenant listing unavailable", error);
        }

        const staticUrls = STATIC_PUBLIC_PATHS.map((path) => ({
          loc: `${CANONICAL_ORIGIN}${path}`,
        }));
        const tenantUrls = publicSlugs.flatMap((site) => {
          if (typeof site?.slug !== "string") return [];
          const loc = publicSiteUrl(site.slug);
          if (!loc) return [];
          const timestamp = Date.parse(site.published_at);
          return [{
            loc,
            ...(Number.isFinite(timestamp) ? { lastmod: new Date(timestamp).toISOString() } : {}),
          }];
        });

        const urls = [...staticUrls, ...tenantUrls];
        const entries = urls.map(({ loc, lastmod }) =>
          `<url><loc>${escapeXml(loc)}</loc>${lastmod ? `<lastmod>${escapeXml(lastmod)}</lastmod>` : ""}</url>`,
        );
        const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries.join("")}</urlset>`;

        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});

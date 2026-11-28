import { createFileRoute } from "@tanstack/react-router";
import { listMarketplaceProducts } from "@/modules/marketplace/catalog.service.server";

export const Route = createFileRoute("/api/marketplace/products")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const limit = Number(url.searchParams.get("limit") ?? 24);
        const offset = Number(url.searchParams.get("offset") ?? 0);
        try {
          const result = await listMarketplaceProducts({
            countryCode: url.searchParams.get("country")?.toUpperCase() || undefined,
            categoryId: url.searchParams.get("category") || undefined,
            query: url.searchParams.get("q") || undefined,
            limit,
            offset,
            ids: url.searchParams.get("ids")?.split(",").filter(Boolean),
          });
          return Response.json(result, {
            headers: { "Cache-Control": "public, max-age=30, s-maxage=60", "Vary": "Accept-Language" },
          });
        } catch (error) {
          const status = error instanceof Error && error.name === "ZodError" ? 400 : 503;
          return Response.json({ error: status === 400 ? "INVALID_CATALOG_FILTERS" : "CATALOG_UNAVAILABLE" }, {
            status, headers: { "Cache-Control": "no-store" },
          });
        }
      },
    },
  },
});

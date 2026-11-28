import { createFileRoute } from "@tanstack/react-router";
import { listMarketplaceCategories } from "@/modules/marketplace/catalog.service.server";

export const Route = createFileRoute("/api/marketplace/categories")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const categories = await listMarketplaceCategories();
          return Response.json({ items: categories }, {
            headers: { "Cache-Control": "public, max-age=300, s-maxage=600" },
          });
        } catch {
          return Response.json({ error: "CATEGORIES_UNAVAILABLE" }, {
            status: 503, headers: { "Cache-Control": "no-store" },
          });
        }
      },
    },
  },
});

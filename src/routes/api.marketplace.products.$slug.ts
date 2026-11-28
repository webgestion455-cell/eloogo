import { createFileRoute } from "@tanstack/react-router";
import { getMarketplaceProductBySlug } from "@/modules/marketplace/catalog.service.server";

export const Route = createFileRoute("/api/marketplace/products/$slug")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        try {
          const product = await getMarketplaceProductBySlug(params.slug);
          if (!product) return Response.json({ error: "PRODUCT_NOT_FOUND" }, { status: 404 });
          return Response.json({ product }, {
            headers: { "Cache-Control": "public, max-age=30, s-maxage=60" },
          });
        } catch (error) {
          const invalid = error instanceof Error && error.name === "ZodError";
          return Response.json({ error: invalid ? "INVALID_PRODUCT_SLUG" : "PRODUCT_UNAVAILABLE" }, {
            status: invalid ? 400 : 503, headers: { "Cache-Control": "no-store" },
          });
        }
      },
    },
  },
});

import { createFileRoute } from "@tanstack/react-router";
import { createMarketplaceProduct } from "@/modules/marketplace/product.service.server";

export const Route = createFileRoute("/api/marketplace/seller/products")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: unknown;
        try { body = await request.json(); }
        catch { return Response.json({ error: "INVALID_JSON" }, { status: 400 }); }

        try {
          const product = await createMarketplaceProduct(request, body as Parameters<typeof createMarketplaceProduct>[1]);
          return Response.json({ product }, { status: 201, headers: { "Cache-Control": "no-store" } });
        } catch (error) {
          const code = error instanceof Error ? error.message : "MARKETPLACE_PRODUCT_CREATE_FAILED";
          const status =
            code === "MARKETPLACE_AUTH_REQUIRED" || code === "MARKETPLACE_AUTH_INVALID" ? 401 :
            code.includes("FORBIDDEN") || code.includes("NOT_VERIFIED") ? 403 :
            code.includes("NOT_AVAILABLE") ? 409 :
            error instanceof Error && error.name === "ZodError" ? 400 : 500;
          return Response.json({ error: code }, { status, headers: { "Cache-Control": "no-store" } });
        }
      },
    },
  },
});

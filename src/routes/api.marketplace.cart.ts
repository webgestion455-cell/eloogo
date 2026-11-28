import { createFileRoute } from "@tanstack/react-router";
import { getMarketplaceCart } from "@/modules/marketplace/cart.read.service.server";

export const Route = createFileRoute("/api/marketplace/cart")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const cart = await getMarketplaceCart(request);
          return Response.json(cart, { headers: { "Cache-Control": "no-store" } });
        } catch (error) {
          const code = error instanceof Error ? error.message : "MARKETPLACE_CART_UNAVAILABLE";
          const status = code === "MARKETPLACE_AUTH_INVALID" ? 401 :
            code === "MARKETPLACE_CART_ACCESS_REQUIRED" ? 401 : 503;
          return Response.json({ error: code }, { status, headers: { "Cache-Control": "no-store" } });
        }
      },
    },
  },
});

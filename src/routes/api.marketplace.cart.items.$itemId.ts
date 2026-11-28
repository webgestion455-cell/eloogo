import { createFileRoute } from "@tanstack/react-router";
import { removeMarketplaceCartItem } from "@/modules/marketplace/cart.read.service.server";

export const Route = createFileRoute("/api/marketplace/cart/items/$itemId")({
  server: {
    handlers: {
      DELETE: async ({ request, params }) => {
        try {
          const result = await removeMarketplaceCartItem(request, params.itemId);
          return Response.json(result, { headers: { "Cache-Control": "no-store" } });
        } catch (error) {
          const code = error instanceof Error ? error.message : "MARKETPLACE_CART_ITEM_REMOVE_FAILED";
          const status = code === "MARKETPLACE_AUTH_INVALID" ? 401 :
            code === "MARKETPLACE_CART_ACCESS_REQUIRED" ? 401 : 500;
          return Response.json({ error: code }, { status, headers: { "Cache-Control": "no-store" } });
        }
      },
    },
  },
});

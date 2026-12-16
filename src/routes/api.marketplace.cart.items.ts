import { createFileRoute } from "@tanstack/react-router";
import { setMarketplaceCartItem } from "@/modules/marketplace/cart.service.server";

export const Route = createFileRoute("/api/marketplace/cart/items")({
  server: {
    handlers: {
      PUT: async ({ request }) => {
        let body: unknown;
        try { body = await request.json(); }
        catch { return Response.json({ error: "INVALID_JSON" }, { status: 400 }); }

        try {
          const result = await setMarketplaceCartItem(request, body as Parameters<typeof setMarketplaceCartItem>[1]);
          return Response.json(result, { headers: { "Cache-Control": "no-store" } });
        } catch (error) {
          const code = error instanceof Error ? error.message : "MARKETPLACE_CART_ITEM_UPDATE_FAILED";
          const status =
            code === "MARKETPLACE_AUTH_INVALID" ? 401 :
            code === "MARKETPLACE_GUEST_TOKEN_REQUIRED" ? 400 :
            code === "MARKETPLACE_INSUFFICIENT_STOCK" ? 409 :
            code === "MARKETPLACE_PRODUCT_UNAVAILABLE" ? 404 :
            code === "MARKETPLACE_DIGITAL_FILE_MISSING" ? 409 :
            code === "MARKETPLACE_CART_CURRENCY_MISMATCH" ? 409 :
            code === "MARKETPLACE_CART_RETRY" ? 409 :
            error instanceof Error && error.name === "ZodError" ? 400 : 500;
          return Response.json({ error: code }, { status, headers: { "Cache-Control": "no-store" } });
        }
      },
    },
  },
});

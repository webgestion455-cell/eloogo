import { createFileRoute } from "@tanstack/react-router";
import { registerMarketplaceSeller } from "@/modules/marketplace/seller.service.server";

export const Route = createFileRoute("/api/marketplace/sellers")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: unknown;
        try { body = await request.json(); }
        catch { return Response.json({ error: "INVALID_JSON" }, { status: 400 }); }

        try {
          const result = await registerMarketplaceSeller(request, body as Parameters<typeof registerMarketplaceSeller>[1]);
          return Response.json(result, { status: 201, headers: { "Cache-Control": "no-store" } });
        } catch (error) {
          const code = error instanceof Error ? error.message : "MARKETPLACE_SELLER_CREATE_FAILED";
          const status =
            code === "MARKETPLACE_AUTH_REQUIRED" || code === "MARKETPLACE_AUTH_INVALID" ? 401 :
            code === "MARKETPLACE_SELLER_COUNTRY_NOT_OPEN" ? 403 :
            code.includes("ALREADY_REGISTERED") ? 409 :
            error instanceof Error && error.name === "ZodError" ? 400 : 500;
          return Response.json({ error: code }, { status, headers: { "Cache-Control": "no-store" } });
        }
      },
    },
  },
});

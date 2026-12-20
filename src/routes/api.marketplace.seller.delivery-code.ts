import { createFileRoute } from "@tanstack/react-router";
import { verifyDeliveryCode } from "@/modules/marketplace/delivery.service.server";
import { marketplaceErrorResponse, readJson } from "@/modules/marketplace/api-errors";

export const Route = createFileRoute("/api/marketplace/seller/delivery-code")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = await readJson(request);
        if (body instanceof Response) return body;
        try {
          return Response.json(
            { delivery: await verifyDeliveryCode(request, body) },
            { headers: { "Cache-Control": "no-store" } },
          );
        } catch (error) {
          return marketplaceErrorResponse(error);
        }
      },
    },
  },
});

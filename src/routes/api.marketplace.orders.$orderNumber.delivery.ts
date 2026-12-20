import { createFileRoute } from "@tanstack/react-router";
import {
  confirmReceipt,
  getBuyerDeliveryState,
} from "@/modules/marketplace/delivery.service.server";
import { marketplaceErrorResponse, readJson } from "@/modules/marketplace/api-errors";

export const Route = createFileRoute("/api/marketplace/orders/$orderNumber/delivery")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        try {
          return Response.json(await getBuyerDeliveryState(request, params.orderNumber), {
            headers: { "Cache-Control": "no-store" },
          });
        } catch (error) {
          return marketplaceErrorResponse(error);
        }
      },
      POST: async ({ request, params }) => {
        const body = await readJson(request);
        if (body instanceof Response) return body;
        try {
          return Response.json(
            { delivery: await confirmReceipt(request, params.orderNumber, body) },
            { headers: { "Cache-Control": "no-store" } },
          );
        } catch (error) {
          return marketplaceErrorResponse(error);
        }
      },
    },
  },
});

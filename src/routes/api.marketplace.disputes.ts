import { createFileRoute } from "@tanstack/react-router";
import { listSellerDisputes, openDispute } from "@/modules/marketplace/disputes.service.server";
import { marketplaceErrorResponse, readJson } from "@/modules/marketplace/api-errors";

export const Route = createFileRoute("/api/marketplace/disputes")({
  server: {
    handlers: {
      /** Seller view of the disputes on its own orders (buyers read theirs from the order delivery endpoint). */
      GET: async ({ request }) => {
        try {
          return Response.json(await listSellerDisputes(request), {
            headers: { "Cache-Control": "no-store" },
          });
        } catch (error) {
          return marketplaceErrorResponse(error);
        }
      },
      POST: async ({ request }) => {
        const body = await readJson(request);
        if (body instanceof Response) return body;
        try {
          return Response.json(
            { dispute: await openDispute(request, body) },
            { status: 201, headers: { "Cache-Control": "no-store" } },
          );
        } catch (error) {
          return marketplaceErrorResponse(error);
        }
      },
    },
  },
});

import { createFileRoute } from "@tanstack/react-router";
import { postDisputeMessage } from "@/modules/marketplace/disputes.service.server";
import { marketplaceErrorResponse, readJson } from "@/modules/marketplace/api-errors";

export const Route = createFileRoute("/api/marketplace/disputes/$id/events")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const body = await readJson(request);
        if (body instanceof Response) return body;
        try {
          return Response.json(
            { dispute: await postDisputeMessage(request, params.id, body) },
            { status: 201, headers: { "Cache-Control": "no-store" } },
          );
        } catch (error) {
          return marketplaceErrorResponse(error);
        }
      },
    },
  },
});

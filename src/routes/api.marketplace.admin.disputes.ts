import { createFileRoute } from "@tanstack/react-router";
import {
  getAdminDisputeCenter,
  resolveDispute,
} from "@/modules/marketplace/disputes.service.server";
import { marketplaceErrorResponse, readJson } from "@/modules/marketplace/api-errors";

export const Route = createFileRoute("/api/marketplace/admin/disputes")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          return Response.json(await getAdminDisputeCenter(request), {
            headers: { "Cache-Control": "no-store" },
          });
        } catch (error) {
          return marketplaceErrorResponse(error);
        }
      },
      POST: async ({ request }) => {
        const body = await readJson(request);
        if (body instanceof Response) return body;
        const { disputeId, ...decision } = (body ?? {}) as Record<string, unknown>;
        try {
          return Response.json(
            { dispute: await resolveDispute(request, String(disputeId ?? ""), decision) },
            { headers: { "Cache-Control": "no-store" } },
          );
        } catch (error) {
          return marketplaceErrorResponse(error);
        }
      },
    },
  },
});

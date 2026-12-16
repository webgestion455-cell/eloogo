import { createFileRoute } from "@tanstack/react-router";
import { createMarketplaceDigitalDownload } from "@/modules/marketplace/digital.service.server";

export const Route = createFileRoute("/api/marketplace/digital-download")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = (await request.json()) as { entitlementId?: string };
          const result = await createMarketplaceDigitalDownload(
            request,
            String(body.entitlementId ?? ""),
          );
          return Response.json(result, {
            headers: { "Cache-Control": "no-store" },
          });
        } catch (error) {
          const code =
            error instanceof Error
              ? error.message
              : "MARKETPLACE_DIGITAL_DOWNLOAD_FAILED";
          return Response.json(
            { error: code },
            { status: code.includes("FORBIDDEN") ? 403 : 400 },
          );
        }
      },
    },
  },
});

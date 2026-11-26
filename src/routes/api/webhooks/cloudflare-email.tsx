import { createFileRoute } from "@tanstack/react-router";
import { handleCloudflareInboundRequest } from "@/lib/server/cloudflare-inbound-handler";

export const Route = createFileRoute("/api/webhooks/cloudflare-email")({
  server: {
    handlers: {
      POST: ({ request }) => handleCloudflareInboundRequest(request),
    },
  },
});

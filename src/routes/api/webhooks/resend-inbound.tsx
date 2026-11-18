import { createFileRoute } from "@tanstack/react-router";
import { handleResendInboundRequest } from "@/lib/server/resend-inbound-handler";

export const Route = createFileRoute("/api/webhooks/resend-inbound")({
  server: {
    handlers: {
      POST: ({ request }) => handleResendInboundRequest(request),
    },
  },
});

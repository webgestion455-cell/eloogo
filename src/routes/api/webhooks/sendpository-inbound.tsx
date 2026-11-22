import { createFileRoute } from "@tanstack/react-router";
import { handleSendpositoryInboundRequest } from "@/lib/server/sendpository-inbound-handler";

export const Route = createFileRoute("/api/webhooks/sendpository-inbound")({
  server: {
    handlers: {
      POST: ({ request }) => handleSendpositoryInboundRequest(request),
    },
  },
});

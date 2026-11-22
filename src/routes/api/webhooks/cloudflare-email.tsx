import { createFileRoute } from "@tanstack/react-router";
import { handleEmailInboundRequest } from "@/lib/server/email-inbound-handler";

export const Route = createFileRoute("/api/webhooks/cloudflare-email")({
  server: { handlers: { POST: ({ request }) => handleEmailInboundRequest(request) } },
});

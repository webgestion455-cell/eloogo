import { createFileRoute } from "@tanstack/react-router";
import { handleEmailInboundRequest } from "@/lib/server/email-inbound-handler";

// Compatibility path retained for the already-configured Cloudflare Email Worker.
export const Route = createFileRoute("/api/webhooks/sendpository-inbound")({
  server: { handlers: { POST: ({ request }) => handleEmailInboundRequest(request) } },
});

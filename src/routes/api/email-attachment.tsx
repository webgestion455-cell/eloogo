import { createFileRoute } from "@tanstack/react-router";
import { resolveCustomerAttachmentToken } from "@/lib/server/email-attachment-links";

export const Route = createFileRoute("/api/email-attachment")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = new URL(request.url).searchParams.get("token") || "";
        const destination = await resolveCustomerAttachmentToken(token).catch(() => null);
        if (!destination) return new Response("Lien de pièce jointe invalide ou indisponible.", { status: 404, headers: { "Cache-Control": "no-store" } });
        return new Response(null, { status: 302, headers: { Location: destination, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
      },
    },
  },
});

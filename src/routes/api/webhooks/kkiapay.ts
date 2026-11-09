import { createFileRoute } from "@tanstack/react-router";
import { verifyKkiapayWebhookSecret } from "@/lib/kkiapay.server";
import { settleKkiapayOrder } from "@/lib/kkiapay-order.server";

export const Route = createFileRoute("/api/webhooks/kkiapay")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawSecret = request.headers.get("x-kkiapay-secret");
        if (!verifyKkiapayWebhookSecret(rawSecret)) return new Response("unauthorized", { status: 401 });
        let payload: Record<string, unknown>;
        try {
          payload = await request.json() as Record<string, unknown>;
        } catch {
          return new Response("invalid payload", { status: 400 });
        }
        const transactionId = String(payload.transactionId ?? payload.transaction_id ?? "");
        const partnerId = String(payload.partnerId ?? payload.partner_id ?? "");
        if (!/^[0-9a-f-]{36}$/i.test(partnerId) || !/^[A-Za-z0-9_-]{4,120}$/.test(transactionId)) {
          return new Response("invalid transaction reference", { status: 400 });
        }
        try {
          const result = await settleKkiapayOrder({ orderId: partnerId, transactionId, trustedPartnerId: partnerId });
          return result === "paid" || result === "rejected" ? new Response("ok") : new Response("pending", { status: 202 });
        } catch (error) {
          console.error("KKiaPay webhook settlement failed", {
            orderId: partnerId,
            errorName: error instanceof Error ? error.name : "unknown",
            errorCode: error instanceof Error ? error.message : "unknown",
          });
          return new Response("verification or settlement failed", { status: 503 });
        }
      },
    },
  },
});

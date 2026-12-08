import { createFileRoute } from "@tanstack/react-router";
import { resolveFedaPayBase } from "@/lib/fedapay-environment";
import { safePaymentRetryPath } from "@/lib/payment-retry";
import { trustedAppOrigin } from "@/lib/trusted-origin.server";

export const Route = createFileRoute("/api/public/fedapay-return")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const marketplaceOrder = url.searchParams.get("mp_order");
        const origin = trustedAppOrigin();
        if (marketplaceOrder && /^EGM-[0-9]{6}-[A-F0-9]{10}$/.test(marketplaceOrder)) {
          return Response.redirect(`${origin}/marketplace/orders/${encodeURIComponent(marketplaceOrder)}?payment_return=1`, 302);
        }
        const retryTo = safePaymentRetryPath(url.searchParams.get("retry_to")) ?? "/app";
        const go = (status: "attente" | "echec") => retryTo === "/investrade"
          ? Response.redirect(`${origin}/investrade?deposit=${status === "attente" ? "processing" : "failed"}`, 302)
          : Response.redirect(`${origin}/paiement/${status}?retry_to=${encodeURIComponent(retryTo)}`, 302);
        const callbackStatus = (url.searchParams.get("status") ?? "").toLowerCase();
        if (["canceled", "cancelled", "declined", "failed", "rejected"].includes(callbackStatus)) return go("echec");
        const key = process.env["FEDAPAY_SECRET_KEY"];
        const rawId = url.searchParams.get("id") ?? url.searchParams.get("transaction_id") ?? url.searchParams.get("transactionId");
        if (!key || !rawId || !/^\d{1,20}$/.test(rawId)) return go("attente");
        try {
          const base = resolveFedaPayBase(process.env["FEDAPAY_ENV"], key);
          const response = await fetch(`${base}/v1/transactions/${encodeURIComponent(rawId)}`, {
            headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
            signal: AbortSignal.timeout(10000),
          });
          const payload = await response.json().catch(() => ({})) as Record<string, any>;
          if (!response.ok) {
            console.error("FedaPay return status lookup failed", { status: response.status });
            return go("attente");
          }
          const tx = payload["v1/transaction"] ?? payload.transaction ?? payload;
          const status = String(tx.status ?? "").toLowerCase();
          if (["canceled", "cancelled", "declined", "failed", "rejected"].includes(status)) return go("echec");
          // The signed webhook, not the browser redirect, is authoritative for activation.
          return go("attente");
        } catch (error) {
          console.error("FedaPay return lookup unavailable", error instanceof Error ? error.name : "unknown");
          return go("attente");
        }
      },
    },
  },
});

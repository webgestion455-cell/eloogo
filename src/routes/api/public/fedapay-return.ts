import { createFileRoute } from "@tanstack/react-router";
import { resolveFedaPayBase } from "@/lib/fedapay-environment";
import { safePaymentRetryPath } from "@/lib/payment-retry";
import { trustedAppOrigin } from "@/lib/trusted-origin.server";

type PaymentReturnStatus = "success" | "pending" | "cancelled" | "failed";

function resolveReturnStatus(value: unknown): PaymentReturnStatus {
  const status = String(value ?? "").toLowerCase();
  if (["approved", "successful", "paid", "completed"].includes(status)) return "success";
  if (["canceled", "cancelled", "user_canceled"].includes(status)) return "cancelled";
  if (["declined", "failed", "rejected", "error"].includes(status)) return "failed";
  return "pending";
}

const MARKETPLACE_ORIGIN = "https://marketplace.eloogo.app";

function redirectToDestination(origin: string, path: string, status: PaymentReturnStatus, transactionId?: string | null) {
  const destination = new URL(path, origin);
  destination.searchParams.set("payment_status", status);
  destination.searchParams.set("payment_provider", "fedapay");
  if (transactionId && /^\d{1,20}$/.test(transactionId)) destination.searchParams.set("payment_reference", transactionId);
  return Response.redirect(destination.toString(), 302);
}

export const Route = createFileRoute("/api/public/fedapay-return")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const origin = trustedAppOrigin();
        const marketplaceOrder = url.searchParams.get("mp_order");
        const retryTo = safePaymentRetryPath(url.searchParams.get("retry_to"));
        const rawId = url.searchParams.get("id") ?? url.searchParams.get("transaction_id") ?? url.searchParams.get("transactionId");
        const key = process.env["FEDAPAY_SECRET_KEY"];
        let returnStatus: PaymentReturnStatus = resolveReturnStatus(url.searchParams.get("status"));
        let transactionId: string | null = rawId && /^\d{1,20}$/.test(rawId) ? rawId : null;

        // The provider lookup is authoritative. A browser-supplied status never marks a
        // payment successful; signed webhooks remain responsible for settlement.
        if (key && transactionId) {
          try {
            const base = resolveFedaPayBase(process.env["FEDAPAY_ENV"], key);
            const response = await fetch(`${base}/v1/transactions/${encodeURIComponent(transactionId)}`, {
              headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
              signal: AbortSignal.timeout(10000),
            });
            const payload = await response.json().catch(() => ({})) as Record<string, any>;
            if (response.ok) {
              const tx = payload["v1/transaction"] ?? payload.transaction ?? payload;
              returnStatus = resolveReturnStatus(tx.status);
            } else {
              console.error("FedaPay return status lookup failed", { status: response.status });
              returnStatus = returnStatus === "cancelled" || returnStatus === "failed" ? returnStatus : "pending";
            }
          } catch (error) {
            console.error("FedaPay return lookup unavailable", error instanceof Error ? error.name : "unknown");
            returnStatus = returnStatus === "cancelled" || returnStatus === "failed" ? returnStatus : "pending";
          }
        } else if (returnStatus === "success") {
          // Never trust a success value in the browser callback without a provider lookup.
          returnStatus = "pending";
        }

        if (marketplaceOrder && /^EGM-[0-9]{6}-[A-F0-9]{10}$/.test(marketplaceOrder)) {
          return redirectToDestination(MARKETPLACE_ORIGIN, `/orders/${encodeURIComponent(marketplaceOrder)}?payment_return=1`, returnStatus, transactionId);
        }
        if (retryTo) return redirectToDestination(origin, retryTo, returnStatus, transactionId);

        // Safe fallback for older callbacks that predate contextual return paths.
        return redirectToDestination(origin, "/app", returnStatus, transactionId);
      },
    },
  },
});

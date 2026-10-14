import { createFileRoute } from "@tanstack/react-router";
import { resolveFedaPayBase } from "@/lib/fedapay-environment";
import { resolveFedaPayPhone } from "@/lib/fedapay-customer";
import { checkDomains, registrarConfigured } from "@/lib/registrar.server";

export const Route = createFileRoute("/api/internal/payment-smoke")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const expected = process.env["ELOOGO_PAYMENT_SMOKE_TOKEN"] ?? "";
        const supplied = request.headers.get("x-eloogo-payment-smoke-token") ?? "";
        if (!expected || supplied.length !== expected.length || supplied !== expected) {
          return new Response("Not found", { status: 404 });
        }
        const key = process.env["FEDAPAY_SECRET_KEY"];
        if (!key) return Response.json({ status: "missing_fedapay_key" }, { status: 503 });
        const base = resolveFedaPayBase(process.env["FEDAPAY_ENV"], key);
        const phone = resolveFedaPayPhone("+22997808080", "Bénin");
        const email = `eloogo-payment-smoke-${crypto.randomUUID()}@example.com`;
        let transactionId: string | null = null;
        let customerId: string | null = null;
        const result: Record<string, unknown> = {
          mode: base === "https://api.fedapay.com" ? "live" : "sandbox",
          customerPhoneFormatted: Boolean(phone),
          transactionStatus: "not_started",
          tokenStatus: "not_started",
          transactionCleanup: "not_needed",
          customerCleanup: "not_needed",
          registrarStatus: "not_checked",
        };

        try {
          if (registrarConfigured()) {
            try {
              const domain = `eloogo-payment-smoke-${Date.now()}.com`;
              const [quote] = await checkDomains([domain]);
              result.registrarStatus = "reachable";
              result.registrarQuoteReturned = Boolean(quote && quote.domain === domain);
              result.registrarAvailability = quote?.available ?? null;
            } catch (error) {
              result.registrarStatus = "error";
              result.registrarError = error instanceof Error ? error.message.slice(0, 100) : "unknown";
            }
          } else {
            result.registrarStatus = "not_configured";
          }

          if (!phone) {
            result.transactionStatus = "phone_format_failed";
          } else {
            const created = await fetch(`${base}/v1/transactions`, {
              method: "POST",
              headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
              signal: AbortSignal.timeout(15000),
              body: JSON.stringify({
                description: "ElooGo automated checkout smoke test (auto-deleted)",
                items: 1,
                amount: 1000,
                currency: { iso: "XOF" },
                callback_url: "https://eloogo.app/paiement/annule?smoke=1",
                customer: { firstname: "ElooGo", lastname: "Smoke Test", email, phone_number: phone },
                custom_metadata: { type: "smoke_test", automated_cleanup: true },
              }),
            });
            const createdJson = await created.json().catch(() => ({})) as Record<string, any>;
            const transaction = createdJson["v1/transaction"] ?? createdJson.transaction ?? createdJson;
            transactionId = transaction?.id != null ? String(transaction.id) : null;
            customerId = transaction?.customer_id != null ? String(transaction.customer_id) : null;
            result.transactionStatus = created.ok && transactionId ? "created" : "rejected";
            result.transactionHttpStatus = created.status;
            if (!created.ok || !transactionId) {
              result.providerError = String(createdJson.message ?? createdJson.errors?.[0]?.message ?? "transaction_create_failed").slice(0, 120);
            } else {
              const tokenResponse = await fetch(`${base}/v1/transactions/${encodeURIComponent(transactionId)}/token`, {
                method: "POST",
                headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
                signal: AbortSignal.timeout(15000),
              });
              const tokenJson = await tokenResponse.json().catch(() => ({})) as Record<string, any>;
              const tokenObject = tokenJson["v1/token"] ?? (typeof tokenJson.token === "object" ? tokenJson.token : undefined) ?? tokenJson.data?.token;
              const tokenUrl = tokenJson.url ?? tokenObject?.url ?? tokenJson.data?.url;
              result.tokenStatus = tokenResponse.ok && typeof tokenUrl === "string" && /^https:\/\//i.test(tokenUrl) ? "created" : "rejected";
              result.tokenHttpStatus = tokenResponse.status;
              result.checkoutUrlReturned = Boolean(tokenUrl);
              if (!tokenResponse.ok || !tokenUrl) result.providerTokenError = String(tokenJson.message ?? tokenJson.errors?.[0]?.message ?? "token_create_failed").slice(0, 120);
            }
          }
        } catch (error) {
          result.transactionStatus = result.transactionStatus === "not_started" ? "network_error" : result.transactionStatus;
          result.error = error instanceof Error ? error.name : "unknown";
        } finally {
          if (transactionId) {
            try {
              const deleted = await fetch(`${base}/v1/transactions/${encodeURIComponent(transactionId)}`, {
                method: "DELETE",
                headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
                signal: AbortSignal.timeout(10000),
              });
              result.transactionCleanup = deleted.ok ? "deleted" : `delete_failed_${deleted.status}`;
            } catch {
              result.transactionCleanup = "delete_network_error";
            }
          }
          if (customerId) {
            try {
              const deleted = await fetch(`${base}/v1/customers/${encodeURIComponent(customerId)}`, {
                method: "DELETE",
                headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
                signal: AbortSignal.timeout(10000),
              });
              result.customerCleanup = deleted.ok ? "deleted" : `delete_failed_${deleted.status}`;
            } catch {
              result.customerCleanup = "delete_network_error";
            }
          }
        }

        return Response.json(result, {
          headers: { "Cache-Control": "no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" },
        });
      },
    },
  },
});

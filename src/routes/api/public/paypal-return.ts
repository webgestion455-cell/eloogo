import { createFileRoute } from "@tanstack/react-router";
import { activatePaidPeriod } from "@/lib/activate-plan.server";
import { safePaymentRetryPath } from "@/lib/payment-retry";
import { trustedAppOrigin } from "@/lib/trusted-origin.server";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

// PayPal redirects the buyer here after approval; only a successful server-side
// capture AND successful activation may show the success screen.
export const Route = createFileRoute("/api/public/paypal-return")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const order = url.searchParams.get("token");
        const retryTo = safePaymentRetryPath(url.searchParams.get("retry_to")) ?? "/app";
        const origin = trustedAppOrigin();
        const go = (s: string) => retryTo === "/investrade" ? Response.redirect(`${origin}/investrade?deposit=${s === "succes" ? "confirmed" : s === "attente" ? "processing" : "failed"}`, 302) : Response.redirect(`${origin}/paiement/${s}?retry_to=${encodeURIComponent(retryTo)}`, 302);
        const id = process.env["PAYPAL_CLIENT_ID"];
        const secret = process.env["PAYPAL_CLIENT_SECRET"];

        if (!order || !/^[A-Z0-9]{10,30}$/.test(order) || !id || !secret) return go("echec");

        try {
          const base = process.env["PAYPAL_ENV"] === "live"
            ? "https://api-m.paypal.com"
            : "https://api-m.sandbox.paypal.com";

          const tokenResponse = await fetch(`${base}/v1/oauth2/token`, {
            method: "POST",
            headers: {
              Authorization: `Basic ${btoa(`${id}:${secret}`)}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: "grant_type=client_credentials",
          });
          if (!tokenResponse.ok) return go("echec");
          const tokenJson = (await tokenResponse.json()) as { access_token?: string };
          if (!tokenJson.access_token) return go("echec");

          const captureResponse = await fetch(`${base}/v2/checkout/orders/${encodeURIComponent(order)}/capture`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${tokenJson.access_token}`,
              "Content-Type": "application/json",
              "PayPal-Request-Id": `cap-${order}`,
            },
          });
          const capture = (await captureResponse.json().catch(() => ({}))) as {
            status?: string;
            purchase_units?: {
              custom_id?: string;
              payments?: { captures?: { amount?: { value?: string; currency_code?: string } }[] };
            }[];
          };

          if (capture.status !== "COMPLETED") {
            return go(capture.status === "PENDING" ? "attente" : "echec");
          }

          const purchaseUnit = capture.purchase_units?.[0];
          const paymentCapture = purchaseUnit?.payments?.captures?.[0];
          const reference = purchaseUnit?.custom_id ?? "";
          const amount = Number(paymentCapture?.amount?.value ?? 0);
          const currency = String(paymentCapture?.amount?.currency_code ?? "").toUpperCase();
          if (!Number.isFinite(amount) || amount <= 0) return go("echec");

          let activated = false;
          if (reference.startsWith("investrade:")) {
            const requestId = reference.slice("investrade:".length);
            if (!/^[0-9a-f-]{36}$/i.test(requestId) || currency !== "USD") return go("echec");
            const { data: settled, error: settlementError } = await db.rpc("investrade_confirm_provider_deposit", {
              p_request_id: requestId,
              p_provider: "paypal",
              p_provider_reference: order,
              p_paid_amount: amount,
              p_currency: currency,
            });
            if (settlementError) {
              console.error("PayPal InvesTrade deposit settlement failed:", settlementError.message);
              return go("attente");
            }
            activated = settled === true;
          } else if (reference.startsWith("dom:")) {
            const [, domainId, yearsText] = reference.split(":");
            const years = Number(yearsText);
            if (!/^[0-9a-f-]{36}$/i.test(domainId ?? "") || !Number.isInteger(years) || years < 1 || years > 5 || currency !== "USD") {
              return go("echec");
            }
            const { fulfillDomainOrder } = await import("@/lib/registrar.server");
            activated = await fulfillDomainOrder({
              domainId,
              paymentRef: `paypal_${order}`,
              paidAmount: amount,
              currency: "USD",
              years,
            });
          } else {
            activated = await activatePaidPeriod({
              eventId: `paypal_${order}`,
              provider: "paypal",
              ref: reference,
              amount,
              currency,
              payload: capture,
            });
          }

          // Never report success unless server-side fulfillment/activation completed.
          return go(activated ? "succes" : "attente");
        } catch (error) {
          console.error("PayPal return processing failed:", error);
          return go("attente");
        }
      },
    },
  },
});

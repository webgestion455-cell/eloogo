import { createFileRoute } from "@tanstack/react-router";
import { activatePaidPeriod } from "@/lib/activate-plan.server";
import { fulfillDomainOrder } from "@/lib/registrar.server";

// PayPal redirects the buyer here after approval; only a successful server-side
// capture AND successful activation may show the success screen.
export const Route = createFileRoute("/api/public/paypal-return")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const order = url.searchParams.get("token");
        const go = (s: string) => Response.redirect(`${url.origin}/paiement/${s}`, 302);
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
          const customId = purchaseUnit?.custom_id ?? "";
          const domainMatch = /^dom:([0-9a-f-]{36}):(\d{1,2})$/i.exec(customId);
          if (domainMatch) {
            const fulfilled = await fulfillDomainOrder({
              domainId: domainMatch[1]!,
              paymentRef: "paypal_" + order,
              paidUsd: Number(paymentCapture?.amount?.value ?? 0),
              years: Number(domainMatch[2]) || 1,
            });
            return go(fulfilled ? "succes" : "attente");
          }
          const activated = await activatePaidPeriod({
            eventId: `paypal_${order}`,
            provider: "paypal",
            ref: purchaseUnit?.custom_id ?? "",
            amount: Number(paymentCapture?.amount?.value ?? 0),
            currency: paymentCapture?.amount?.currency_code ?? "EUR",
            payload: capture,
          });

          // Never tell a customer their plan is active if activation failed or
          // could not be confirmed. The webhook/retry can complete asynchronously.
          return go(activated ? "succes" : "attente");
        } catch (error) {
          console.error("PayPal return processing failed:", error);
          return go("attente");
        }
      },
    },
  },
});

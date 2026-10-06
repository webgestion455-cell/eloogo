import { createFileRoute } from "@tanstack/react-router";
import { activatePaidPeriod } from "@/lib/activate-plan.server";

// PayPal redirects the buyer here after approval; we capture server-side and only trust PayPal's response.
export const Route = createFileRoute("/api/public/paypal-return")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const order = url.searchParams.get("token");
        const go = (s: string) => Response.redirect(`${url.origin}/paiement/${s}`, 302);
        const id = process.env["PAYPAL_CLIENT_ID"], secret = process.env["PAYPAL_CLIENT_SECRET"];
        if (!order || !/^[A-Z0-9]{10,30}$/.test(order) || !id || !secret) return go("echec");
        const base = process.env["PAYPAL_ENV"] === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
        const tok = (await (await fetch(`${base}/v1/oauth2/token`, { method: "POST", headers: { Authorization: `Basic ${btoa(`${id}:${secret}`)}`, "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" })).json()) as { access_token?: string };
        if (!tok.access_token) return go("echec");
        const r = await fetch(`${base}/v2/checkout/orders/${order}/capture`, { method: "POST", headers: { Authorization: `Bearer ${tok.access_token}`, "Content-Type": "application/json", "PayPal-Request-Id": `cap-${order}` } });
        const j = (await r.json()) as { status?: string; purchase_units?: { custom_id?: string; payments?: { captures?: { amount: { value: string; currency_code: string } }[] } }[] };
        if (j.status !== "COMPLETED") return go(j.status === "PENDING" ? "attente" : "echec");
        const pu = j.purchase_units?.[0];
        const cap = pu?.payments?.captures?.[0];
        await activatePaidPeriod({ eventId: `paypal_${order}`, provider: "paypal", ref: pu?.custom_id ?? "", amount: Number(cap?.amount.value ?? 0), currency: cap?.amount.currency_code ?? "EUR", payload: j });
        return go("succes");
      },
    },
  },
});

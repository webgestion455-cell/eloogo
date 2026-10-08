import { createFileRoute } from "@tanstack/react-router";
import { activatePaidPeriod } from "@/lib/activate-plan.server";

// FedaPay (Mobile Money) webhook. Signature "t=...,s=..." = HMAC-SHA256(secret, `${t}.${body}`).
async function valid(body: string, header: string, secret: string) {
  const p = Object.fromEntries(header.split(",").map((x) => x.split("=") as [string, string]));
  if (!p["t"] || !p["s"] || Math.abs(Date.now() / 1000 - Number(p["t"])) > 300) return false;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const hex = Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${p["t"]}.${body}`))), (b) => b.toString(16).padStart(2, "0")).join("");
  return hex.length === p["s"].length && [...hex].reduce((a, c, i) => a | (c.charCodeAt(0) ^ p["s"]!.charCodeAt(i)), 0) === 0;
}

export const Route = createFileRoute("/api/public/fedapay-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["FEDAPAY_WEBHOOK_SECRET"];
        if (!secret) return new Response("not configured", { status: 503 });
        const body = await request.text();
        if (!(await valid(body, request.headers.get("x-fedapay-signature") ?? "", secret))) return new Response("bad signature", { status: 400 });
        const ev = JSON.parse(body) as { name: string; entity: { id: number; amount: number; status: string; custom_metadata?: { ref?: string; price_usd?: number } } };
        if (ev.name === "transaction.approved" && ev.entity.custom_metadata?.ref) {
          await activatePaidPeriod({ eventId: `fedapay_${ev.entity.id}`, provider: "fedapay", ref: ev.entity.custom_metadata.ref, amount: ev.entity.amount, currency: "XOF", payload: ev, priceUsd: ev.entity.custom_metadata.price_usd ?? null });
        }
        return new Response("ok");
      },
    },
  },
});

import { createFileRoute } from "@tanstack/react-router";
import { reconcileQosPayIntent } from "@/lib/qospay-payment.server";

function findReference(value: unknown, depth = 0): string | null {
  if (depth > 5 || value == null) return null;
  if (Array.isArray(value)) {
    for (const item of value) { const found = findReference(item, depth + 1); if (found) return found; }
    return null;
  }
  if (typeof value !== "object") return null;
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (["transref", "transactionreference", "merchantreference"].includes(key.toLowerCase()) && typeof item === "string") return item;
  }
  for (const item of Object.values(value as Record<string, unknown>)) {
    const found = findReference(item, depth + 1);
    if (found) return found;
  }
  return null;
}

export const Route = createFileRoute("/api/webhooks/qospay")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let payload: unknown;
        try {
          const type = request.headers.get("content-type") ?? "";
          if (type.includes("application/x-www-form-urlencoded")) {
            const form = await request.formData();
            payload = Object.fromEntries(form.entries());
          } else {
            payload = await request.json();
          }
        } catch {
          return new Response("invalid payload", { status: 400 });
        }
        const transRef = findReference(payload);
        if (!transRef || !/^ELG-[0-9a-f-]{36}$/i.test(transRef)) {
          return new Response("reference missing", { status: 400 });
        }
        try {
          const result = await reconcileQosPayIntent(transRef);
          if (result.status === "unknown") return new Response("unknown reference", { status: 404 });
          if (result.status === "pending" || result.status === "reversal_review_required") {
            return new Response("accepted", { status: 202 });
          }
          return new Response("ok", { status: 200 });
        } catch (error) {
          console.error("QOSPAY webhook reconciliation failed", error instanceof Error ? error.message : "unknown");
          return new Response("retry", { status: 500 });
        }
      },
    },
  },
});

import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

function constantTimeEqual(a: string, b: string) {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function normalizeStatus(event: any): "sent" | "delivered" | "delayed" | "bounced" | "failed" | "complained" | null {
  const value = String(event.event || event.type || event.RecordType || event.recordType || "").toLowerCase().replace(/[\s_-]/g, "");
  if (["sent", "request", "emailsent"].includes(value)) return "sent";
  if (["delivered", "delivery", "emaildelivered"].includes(value)) return "delivered";
  if (["deferred", "delayed", "softbounce", "transient"].includes(value)) return "delayed";
  if (["hardbounce", "bounce", "bounced"].includes(value)) return "bounced";
  if (["spam", "spamcomplaint", "complaint", "complained"].includes(value)) return "complained";
  if (["blocked", "invalid", "failed", "error", "reject"].includes(value)) return "failed";
  return null;
}

export const Route = createFileRoute("/api/webhooks/email-provider")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env.EMAIL_PROVIDER_WEBHOOK_SECRET || "";
        const auth = request.headers.get("authorization") || "";
        const supplied = request.headers.get("x-eloogo-webhook-secret") || (auth.startsWith("Bearer ") ? auth.slice(7) : "");
        if (!secret || !constantTimeEqual(secret, supplied)) return Response.json({ error: "Unauthorized webhook" }, { status: 401 });

        const raw = await request.text();
        if (!raw || raw.length > 512 * 1024) return Response.json({ error: "Invalid payload" }, { status: 413 });
        let payload: any;
        try { payload = JSON.parse(raw); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
        const events = Array.isArray(payload) ? payload : [payload];
        let processed = 0;
        for (const event of events) {
          const status = normalizeStatus(event);
          const messageId = String(event["message-id"] || event.MessageID || event.messageId || event.email_id || event.data?.email_id || event.data?.id || event.mail?.messageId || "").trim();
          if (!status || !messageId || messageId.length > 300) continue;
          const detail = String(event.reason || event.Description || event.message || event.response || event.data?.bounce?.message || event.data?.failed?.reason || "").slice(0, 500);
          const patch = {
            delivery_status: status,
            delivery_error: ["bounced", "failed", "complained", "delayed"].includes(status) ? detail || status : null,
          };
          const updates = await Promise.all([
            db.from("tenant_customer_email_messages").update(patch).eq("provider_message_id", messageId).eq("sender_type", "business"),
            db.from("platform_customer_email_messages").update(patch).eq("provider_message_id", messageId).eq("sender_type", "eloogo"),
            db.from("contact_message_replies").update(patch).eq("provider_message_id", messageId).not("author_id", "is", null),
          ]);
          const failed = updates.find(result => result.error);
          if (failed?.error) {
            console.error("[email-provider-webhook] delivery update failed", { messageId, error: failed.error.message });
            return Response.json({ error: "Unable to persist delivery status" }, { status: 500 });
          }
          await (db as any).from("email_outbox").update({
            status: ["bounced", "failed", "complained"].includes(status) ? "failed" : "sent",
            last_error: patch.delivery_error,
            updated_at: new Date().toISOString(),
          }).eq("provider_message_id", messageId);
          processed++;
        }
        return Response.json({ ok: true, processed });
      },
    },
  },
});

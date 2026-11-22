import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { handleSendpositoryInboundRequest } from "@/lib/server/sendpository-inbound-handler";

function constantTimeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function verifySignature(rawBody: string, header: string, secret: string) {
  if (!header || !secret) return false;
  const fields: Record<string, string> = {};
  for (const part of header.split(",")) {
    const index = part.indexOf("=");
    if (index > 0) fields[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  }
  const timestamp = fields.t || "";
  const supplied = fields.v1 || "";
  const seconds = Number(timestamp);
  if (!Number.isFinite(seconds) || Math.abs(Date.now() / 1000 - seconds) > 300 || !supplied) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(timestamp + "." + rawBody)));
  const expectedHex = Array.from(signature, b => b.toString(16).padStart(2, "0")).join("");
  let binary = "";
  for (const byte of signature) binary += String.fromCharCode(byte);
  const expectedBase64 = btoa(binary);
  return constantTimeEqual(expectedHex.toLowerCase(), supplied.toLowerCase()) || constantTimeEqual(expectedBase64, supplied);
}

export const Route = createFileRoute("/api/webhooks/sendpository")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawBody = await request.text();
        if (!rawBody || rawBody.length > 30 * 1024 * 1024) return Response.json({ error: "Invalid webhook payload" }, { status: 413 });
        const secret = process.env.SENDPOSITORY_WEBHOOK_SECRET || "";
        const signature = request.headers.get("sendpository-signature") || "";
        if (!(await verifySignature(rawBody, signature, secret))) return Response.json({ error: "Invalid Sendpository webhook signature" }, { status: 401 });
        let event: any;
        try { event = JSON.parse(rawBody); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }

        const statuses: Record<string, string> = {
          "email.scheduled": "pending",
          "email.sent": "sent",
          "email.delivered": "delivered",
          "email.delayed": "delayed",
          "email.bounced": "bounced",
          "email.failed": "failed",
          "email.complained": "complained",
        };
        if (event.type === "email.received") {
          const emailId = String(event.data?.received_email_id || event.data?.email_id || event.data?.id || event.data?.inbound_id || event.data?.inbound?.id || "");
          if (!emailId || emailId.length > 200) return Response.json({ error: "Missing received email ID" }, { status: 400 });
          const apiKey = process.env.SENDPOSITORY_API_KEY || "";
          if (!apiKey) return Response.json({ error: "Sendpository inbound integration is not configured" }, { status: 503 });
          const detailResponse = await fetch("https://api.sendpository.com/v1/inbound/" + encodeURIComponent(emailId), {
            headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
            signal: AbortSignal.timeout(20000),
          });
          if (!detailResponse.ok) {
            console.error("[sendpository-webhook] unable to retrieve inbound email", detailResponse.status);
            return Response.json({ error: "Unable to retrieve received email from Sendpository" }, { status: 502 });
          }
          const detailBody = await detailResponse.json() as any;
          const detail = detailBody.data || detailBody;
          const inbound = {
            ...detail,
            id: detail.id || emailId,
            messageId: detail.message_id || detail.messageId || emailId,
            from: detail.from,
            to: detail.to,
            received_for: detail.received_for || event.data?.received_for || event.data?.to || [],
            cc: detail.cc,
            subject: detail.subject,
            html: detail.html || "",
            text: detail.text || "",
            attachments: Array.isArray(detail.attachments) ? detail.attachments : [],
          };
          const forwarded = await handleSendpositoryInboundRequest(new Request("https://eloogo.internal/api/webhooks/sendpository-inbound", {
            method: "POST",
            headers: { "content-type": "application/json", "x-sendpository-inbound-secret": secret },
            body: JSON.stringify(inbound),
          }));
          if (!forwarded.ok) {
            const responseText = await forwarded.text();
            console.error("[sendpository-webhook] inbound processor rejected message", forwarded.status, responseText.slice(0, 500));
            return Response.json({ error: "Sendpository inbound processor could not process received email" }, { status: 502 });
          }
          return Response.json({ ok: true, processed: true });
        }

        const status = statuses[String(event.type || "")];
        if (!status) return Response.json({ ok: true, ignored: true });
        const emailId = String(event.data?.email_id || event.data?.id || "");
        if (!emailId || emailId.length > 200) return Response.json({ error: "Missing email ID" }, { status: 400 });
        const detail = event.data?.bounce?.message || event.data?.failed?.reason || event.data?.failed?.message || event.data?.complaint?.message || event.data?.reason || "";
        const deliveryError = ["bounced", "failed", "complained", "delayed"].includes(status)
          ? String(detail || (status === "delayed" ? "Le serveur destinataire retarde temporairement la livraison." : "État de livraison signalé par Sendpository.")).slice(0, 500)
          : null;
        const allowedPrevious: Record<string, string[]> = {
          pending: ["pending"],
          sent: ["pending", "sent"],
          delayed: ["pending", "sent", "delayed"],
          delivered: ["pending", "sent", "delayed", "delivered"],
          bounced: ["pending", "sent", "delayed", "delivered", "bounced"],
          failed: ["pending", "sent", "delayed", "failed"],
          complained: ["pending", "sent", "delayed", "delivered", "complained"],
        };
        const patch = { delivery_status: status, delivery_error: deliveryError };
        const updates = await Promise.all([
          db.from("tenant_customer_email_messages").update(patch).eq("provider_message_id", emailId).eq("sender_type", "business").in("delivery_status", allowedPrevious[status]),
          db.from("platform_customer_email_messages").update(patch).eq("provider_message_id", emailId).eq("sender_type", "eloogo").in("delivery_status", allowedPrevious[status]),
          db.from("contact_message_replies").update(patch).eq("provider_message_id", emailId).not("author_id", "is", null),
        ]);
        const failed = updates.find(result => result.error);
        if (failed?.error) {
          console.error("[sendpository-webhook] delivery status persistence failed", { eventType: event.type, emailId, error: failed.error.message });
          return Response.json({ error: "Unable to persist delivery status" }, { status: 500 });
        }
        return Response.json({ ok: true, deliveryStatus: status });
      },
    },
  },
});

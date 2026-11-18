import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { handleResendInboundRequest } from "@/lib/server/resend-inbound-handler";

function decodeBase64(value: string) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}

async function verifyResendSignature(rawBody: string, request: Request, secret: string) {
  const id = request.headers.get("svix-id") || "";
  const timestamp = request.headers.get("svix-timestamp") || "";
  const signatures = request.headers.get("svix-signature") || "";
  if (!id || !timestamp || !signatures || !secret.startsWith("whsec_")) return false;
  const timestampNumber = Number(timestamp);
  if (!Number.isFinite(timestampNumber) || Math.abs(Date.now() / 1000 - timestampNumber) > 300) return false;
  let keyBytes: Uint8Array;
  try { keyBytes = decodeBase64(secret.slice(6)); } catch { return false; }
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = new TextEncoder().encode(id + "." + timestamp + "." + rawBody);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, signed));
  let binary = "";
  for (const byte of digest) binary += String.fromCharCode(byte);
  const expected = btoa(binary);
  return signatures.split(" ").some((entry) => {
    const [version, value] = entry.split(",");
    return version === "v1" && constantTimeEqual(expected, value || "");
  });
}

export const Route = createFileRoute("/api/webhooks/resend")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawBody = await request.text();
        if (!rawBody || rawBody.length > 256 * 1024) return Response.json({ error: "Invalid webhook payload" }, { status: 413 });
        const secret = process.env.RESEND_WEBHOOK_SECRET || "";
        if (!secret || !(await verifyResendSignature(rawBody, request, secret))) {
          return Response.json({ error: "Invalid Resend webhook signature" }, { status: 401 });
        }
        let event: any;
        try { event = JSON.parse(rawBody); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
        const deliveryStatuses: Record<string, string> = {
          "email.sent": "sent",
          "email.delivered": "delivered",
          "email.delivery_delayed": "delayed",
          "email.bounced": "bounced",
          "email.failed": "failed",
          "email.complained": "complained",
          "email.suppressed": "suppressed",
        };
        if (event.type !== "email.received") {
          const status = deliveryStatuses[String(event.type || "")];
          if (!status) return Response.json({ ok: true, ignored: true });
          const emailId = String(event.data?.email_id || "");
          if (!emailId || emailId.length > 200) return Response.json({ error: "Missing email ID" }, { status: 400 });
          const detail = event.data?.bounce?.message || event.data?.failed?.reason || event.data?.failed?.message || event.data?.suppressed?.reason || event.data?.suppressed?.message || event.data?.complaint?.message || "";
          const deliveryError = status === "bounced" || status === "failed" || status === "complained" || status === "suppressed" || status === "delayed"
            ? String(detail || (status === "delayed" ? "Le serveur destinataire retarde temporairement la livraison." : status === "delivered" ? "" : "État de livraison signalé par Resend.")).slice(0, 500)
            : null;
          const allowedPrevious: Record<string, string[]> = {
            sent: ["pending", "sent"],
            delayed: ["pending", "sent", "delayed"],
            delivered: ["pending", "sent", "delayed", "delivered"],
            bounced: ["pending", "sent", "delayed", "delivered", "bounced"],
            failed: ["pending", "sent", "delayed", "failed"],
            complained: ["pending", "sent", "delayed", "delivered", "complained"],
            suppressed: ["pending", "sent", "delayed", "delivered", "bounced", "failed", "complained", "suppressed"],
          };
          const patch = { delivery_status: status, delivery_error: deliveryError };
          const updates = await Promise.all([
            db.from("tenant_customer_email_messages").update(patch).eq("provider_message_id", emailId).eq("sender_type", "business").in("delivery_status", allowedPrevious[status]),
            db.from("platform_customer_email_messages").update(patch).eq("provider_message_id", emailId).eq("sender_type", "eloogo").in("delivery_status", allowedPrevious[status]),
            db.from("contact_message_replies").update(patch).eq("provider_message_id", emailId).not("author_id", "is", null),
          ]);
          const failed = updates.find((result) => result.error);
          if (failed?.error) {
            console.error("[resend-webhook] delivery status persistence failed", { eventType: event.type, emailId, error: failed.error.message });
            return Response.json({ error: "Unable to persist delivery status" }, { status: 500 });
          }
          return Response.json({ ok: true, deliveryStatus: status });
        }
        const emailId = String(event.data?.email_id || event.data?.id || "");
        if (!emailId || emailId.length > 200) return Response.json({ error: "Missing received email ID" }, { status: 400 });
        const apiKey = process.env.RESEND_API_KEY || "";
        const inboundSecret = process.env.RESEND_WEBHOOK_SECRET || "";
        if (!apiKey || !inboundSecret) return Response.json({ error: "Resend inbound email integration is not configured" }, { status: 503 });
        const detailResponse = await fetch("https://api.resend.com/emails/receiving/" + encodeURIComponent(emailId), {
          headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
        });
        if (!detailResponse.ok) {
          console.error("[resend-webhook] failed to retrieve received email", detailResponse.status);
          return Response.json({ error: "Unable to retrieve received email from Resend" }, { status: 502 });
        }
        const detail = await detailResponse.json() as any;
        const rawUrl = String(detail.raw?.download_url || "");
        if (!rawUrl || !rawUrl.startsWith("https://")) return Response.json({ error: "Resend did not provide the original MIME message" }, { status: 502 });
        const rawResponse = await fetch(rawUrl);
        if (!rawResponse.ok) return Response.json({ error: "Unable to download original MIME message" }, { status: 502 });
        const mime = await rawResponse.arrayBuffer();
        if (!mime.byteLength || mime.byteLength > 30 * 1024 * 1024) return Response.json({ error: "Received message exceeds supported size" }, { status: 413 });
        const recipient = Array.isArray(detail.received_for) && detail.received_for.length
          ? detail.received_for.join(",")
          : (Array.isArray(detail.to) ? detail.to.join(",") : "");
        const forwarded = await handleResendInboundRequest(new Request("https://eloogo.internal/api/webhooks/resend-inbound", {
          method: "POST",
          headers: {
            "content-type": "message/rfc822",
            "x-eloogo-inbound-secret": inboundSecret,
            "x-eloogo-envelope-to": recipient,
            "x-eloogo-envelope-from": String(detail.from || ""),
          },
          body: mime,
        }));
        const responseText = await forwarded.text();
        if (!forwarded.ok) {
          console.error("[resend-webhook] inbound processor rejected message", forwarded.status, responseText.slice(0, 500));
          return Response.json({ error: "Resend inbound processor could not process received email" }, { status: 502 });
        }
        return Response.json({ ok: true, processed: true });
      },
    },
  },
});

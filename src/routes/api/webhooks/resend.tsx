import { createFileRoute } from "@tanstack/react-router";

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
        if (event.type !== "email.received") return Response.json({ ok: true, ignored: true });
        const emailId = String(event.data?.email_id || event.data?.id || "");
        if (!emailId || emailId.length > 200) return Response.json({ error: "Missing received email ID" }, { status: 400 });
        const apiKey = process.env.RESEND_API_KEY || "";
        const inboundSecret = process.env.CLOUDFLARE_INBOUND_SECRET || "";
        if (!apiKey || !inboundSecret) return Response.json({ error: "Inbound email integration is not configured" }, { status: 503 });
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
        const forwarded = await fetch(new URL("/api/webhooks/cloudflare-inbound", request.url), {
          method: "POST",
          headers: {
            "content-type": "message/rfc822",
            "x-eloogo-inbound-secret": inboundSecret,
            "x-eloogo-envelope-to": recipient,
            "x-eloogo-envelope-from": String(detail.from || ""),
          },
          body: mime,
        });
        const responseText = await forwarded.text();
        if (!forwarded.ok) {
          console.error("[resend-webhook] legacy inbound processor rejected message", forwarded.status, responseText.slice(0, 500));
          return Response.json({ error: "ElooGo could not process received email" }, { status: 502 });
        }
        return Response.json({ ok: true, processed: true });
      },
    },
  },
});

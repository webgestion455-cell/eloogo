import { definePlugin } from "nitro";
import { handleSendpositoryInboundRequest } from "../lib/server/sendpository-inbound-handler";

type CloudflareInboundEmail = {
  from: string;
  to: string;
  raw: ReadableStream<Uint8Array>;
};

type CloudflareEmailHookEvent = {
  message: CloudflareInboundEmail;
};

/**
 * Cloudflare Email Routing delivers the original RFC 822/MIME stream here.
 * Reuse ElooGo's existing inbound parser and persistence pipeline so messages,
 * aliases, threading, notifications and attachment links keep their current
 * behaviour. Sendpository remains the outbound provider.
 */
export default definePlugin((nitroApp) => {
  nitroApp.hooks.hook("cloudflare:email", async ({ message }: CloudflareEmailHookEvent) => {
    if (!message?.raw || !message.to || !message.from) {
      throw new Error("[cloudflare-email] Invalid inbound email envelope");
    }

    // The stream is single-use. Buffer it exactly once before parsing.
    const rawMime = await new Response(message.raw).arrayBuffer();
    if (!rawMime.byteLength || rawMime.byteLength > 30 * 1024 * 1024) {
      throw new Error("[cloudflare-email] Inbound MIME message is empty or too large");
    }

    const secret = process.env.SENDPOSITORY_WEBHOOK_SECRET || "";
    if (!secret) {
      throw new Error("[cloudflare-email] SENDPOSITORY_WEBHOOK_SECRET is not configured");
    }

    const request = new Request("https://eloogo.internal/api/webhooks/sendpository-inbound", {
      method: "POST",
      headers: {
        "content-type": "message/rfc822",
        "x-sendpository-inbound-secret": secret,
        "x-eloogo-envelope-to": message.to,
        "x-eloogo-envelope-from": message.from,
      },
      body: rawMime,
    });

    const response = await handleSendpositoryInboundRequest(request);
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500);
      throw new Error("[cloudflare-email] ElooGo inbound processing failed (" + response.status + "): " + detail);
    }

    console.info("[cloudflare-email] inbound message processed", {
      recipient: message.to,
      status: response.status,
    });
  });
});

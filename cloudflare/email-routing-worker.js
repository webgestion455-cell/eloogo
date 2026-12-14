export default {
  async email(message, env) {
    if (!env.CLOUDFLARE_EMAIL_ROUTING_SECRET) {
      throw new Error("Cloudflare Email Routing secret is not configured");
    }
    if (!env.ELOOGO) {
      throw new Error("ElooGo service binding is not configured");
    }

    const raw = await new Response(message.raw).arrayBuffer();
    if (!raw.byteLength || raw.byteLength > 30 * 1024 * 1024) {
      message.setReject("ElooGo cannot accept an empty or oversized email message");
      return;
    }

    const request = new Request("https://eloogo.app/api/webhooks/cloudflare-email", {
      method: "POST",
      headers: {
        "content-type": "message/rfc822",
        "x-eloogo-inbound-secret": env.CLOUDFLARE_EMAIL_ROUTING_SECRET,
        "x-eloogo-envelope-from": String(message.from || "").slice(0, 320),
        "x-eloogo-envelope-to": String(message.to || "").slice(0, 320),
      },
      body: raw,
    });
    const response = await env.ELOOGO.fetch(request);

    if (response.status >= 500) {
      const detail = (await response.text().catch(() => "")).slice(0, 300);
      console.error("ElooGo inbound processor unavailable", response.status, detail);
      throw new Error("ElooGo inbound processor unavailable");
    }

    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 300);
      console.error("ElooGo inbound email rejected", response.status, detail);
      message.setReject("ElooGo could not process this email");
    }
  },

  async fetch() {
    return new Response("ElooGo Cloudflare Email Routing is active", {
      status: 200,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  },
};

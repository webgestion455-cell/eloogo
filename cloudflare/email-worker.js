export default {
  async email(message, env) {
    const raw = await new Response(message.raw).arrayBuffer();
    const response = await fetch(env.INGEST_URL, {
      method: "POST",
      headers: {
        "content-type": "message/rfc822",
        "x-eloogo-envelope-from": message.from,
        "x-eloogo-envelope-to": message.to,
        "x-eloogo-inbound-secret": env.INGEST_SECRET,
      },
      body: raw,
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error("ElooGo inbound ingestion failed", response.status, detail.slice(0, 300));
      message.setReject("ElooGo could not process this message; please retry later.");
    }
  },
};

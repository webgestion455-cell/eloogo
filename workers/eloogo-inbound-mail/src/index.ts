interface Env {
  INGEST_URL: string;
  INGEST_SECRET: string;
  INBOUND_ARCHIVE: R2Bucket;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function ingest(raw: ArrayBuffer, from: string, to: string, env: Env) {
  const delays = [0, 400, 1200, 2800];
  let lastStatus = 0;
  let lastBody = "";
  for (let attempt = 0; attempt < delays.length; attempt++) {
    if (delays[attempt]) await sleep(delays[attempt]!);
    try {
      const response = await fetch(env.INGEST_URL, {
        method: "POST",
        headers: {
          "content-type": "message/rfc822",
          "x-eloogo-envelope-from": from,
          "x-eloogo-envelope-to": to,
          "x-eloogo-inbound-secret": env.INGEST_SECRET,
        },
        body: raw,
      });
      lastStatus = response.status;
      lastBody = (await response.text().catch(() => "")).slice(0, 400);
      if (response.ok) return { ok: true, status: response.status, attempts: attempt + 1 };
      if (response.status < 500 && response.status !== 408 && response.status !== 429) break;
      console.error("ElooGo inbound ingestion retryable response", { status: response.status, attempt: attempt + 1 });
    } catch (error) {
      lastBody = error instanceof Error ? error.message.slice(0, 200) : "network_error";
      console.error("ElooGo inbound ingestion network failure", { attempt: attempt + 1, error: lastBody });
    }
  }
  return { ok: false, status: lastStatus, detail: lastBody, attempts: delays.length };
}

async function replayPending(env: Env) {
  let cursor: string | undefined;
  let processed = 0;
  for (let page = 0; page < 5; page++) {
    const batch = await env.INBOUND_ARCHIVE.list({ prefix: "pending/", limit: 50, cursor });
    for (const item of batch.objects) {
      const object = await env.INBOUND_ARCHIVE.get(item.key);
      if (!object) continue;
      const meta = object.customMetadata || item.customMetadata || {};
      const from = meta.from || "";
      const to = meta.to || "";
      if (!from || !to) {
        console.error("ElooGo inbound archive object missing envelope metadata", { key: item.key });
        continue;
      }
      const result = await ingest(await object.arrayBuffer(), from, to, env);
      if (result.ok) {
        await env.INBOUND_ARCHIVE.delete(item.key);
        processed++;
      } else {
        console.error("ElooGo archived inbound email remains queued", { key: item.key, status: result.status, detail: result.detail });
      }
    }
    if (!batch.truncated) break;
    cursor = batch.cursor;
  }
  if (processed) console.log("ElooGo inbound archive replay completed", { processed });
}

export default {
  async email(message: EmailMessage, env: Env) {
    const raw = await new Response(message.raw).arrayBuffer();
    const key = "pending/" + Date.now() + "-" + crypto.randomUUID() + ".eml";
    try {
      await env.INBOUND_ARCHIVE.put(key, raw, {
        httpMetadata: { contentType: "message/rfc822" },
        customMetadata: { from: message.from, to: message.to, receivedAt: new Date().toISOString() },
      });
    } catch (error) {
      console.error("ElooGo could not durably archive inbound email", {
        error: error instanceof Error ? error.message : "archive_error",
      });
      message.setReject("550 5.7.1 ElooGo could not securely store this message. Please retry later.");
      return;
    }

    const result = await ingest(raw, message.from, message.to, env);
    if (result.ok) {
      await env.INBOUND_ARCHIVE.delete(key);
      console.log("ElooGo inbound email ingested", { status: result.status, attempts: result.attempts });
    } else {
      // Preserve the original MIME in R2 and let the scheduled consumer retry it.
      // A temporary application failure must never bounce a customer's reply.
      console.error("ElooGo inbound email retained for automatic retry", {
        archiveKey: key,
        status: result.status,
        detail: result.detail,
      });
    }
  },

  async scheduled(_controller: ScheduledController, env: Env) {
    await replayPending(env);
  },

  async fetch(request: Request) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json({ service: "eloogo-inbound-mail", status: "ok", durableRetry: true });
    }
    return new Response("Not found", { status: 404 });
  },
};

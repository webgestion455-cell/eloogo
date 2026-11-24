export type EmailAttachment = { name: string; content: string; type?: string };
export type EmailInput = {
  to: string; subject: string; htmlContent: string; textContent?: string;
  sender: { name: string; email: string }; replyTo?: { name?: string; email: string };
  attachment?: EmailAttachment[]; headers?: Record<string, string>; idempotencyKey?: string; disableQueue?: boolean;
};
export type EmailResult =
  | { ok: true; id: string; provider: "brevo" | "gmail" | "sendpository" | "queued" }
  | { ok: false; status?: number; error: string; provider?: "brevo" | "gmail" | "sendpository"; ambiguous?: boolean };

const clean = (value: string, max: number) => value.replace(/[\r\n<>"]/g, " ").trim().slice(0, max);
const validEmail = (value: string) => /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value);
const timeout = () => AbortSignal.timeout(18_000);

async function sendBrevo(input: EmailInput, key: string): Promise<EmailResult> {
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    signal: timeout(),
    headers: {
      "api-key": key,
      accept: "application/json",
      "content-type": "application/json",
      ...(input.idempotencyKey ? { "idempotency-key": input.idempotencyKey.slice(0, 128) } : {}),
    },
    body: JSON.stringify({
      sender: { name: clean(input.sender.name || "ElooGo", 120), email: input.sender.email.trim() },
      to: [{ email: input.to.trim() }],
      subject: clean(input.subject, 250),
      htmlContent: input.htmlContent,
      textContent: input.textContent || input.htmlContent.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(),
      ...(input.replyTo ? { replyTo: { email: input.replyTo.email.trim(), ...(input.replyTo.name ? { name: clean(input.replyTo.name, 120) } : {}) } } : {}),
      ...(input.attachment?.length ? { attachment: input.attachment.map(file => ({ name: clean(file.name, 180), content: file.content })) } : {}),
      ...(input.headers && Object.keys(input.headers).length ? { headers: input.headers } : {}),
    }),
  });
  const body = await response.json().catch(() => ({})) as { messageId?: string; message?: string; code?: string };
  if (!response.ok || !body.messageId) {
    return { ok: false, status: response.status, error: String(body.message || body.code || "Brevo delivery failed").slice(0, 500), provider: "brevo" };
  }
  return { ok: true, id: body.messageId, provider: "brevo" };
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function encodeHeader(value: string): string {
  const safe = clean(value, 500);
  if (/^[\x20-\x7E]*$/.test(safe)) return safe;
  return `=?UTF-8?B?${toBase64(new TextEncoder().encode(safe))}?=`;
}

function wrapBase64(value: string): string {
  return value.match(/.{1,76}/g)?.join("\r\n") || "";
}

function buildGmailRaw(input: EmailInput, senderEmail: string): string {
  const boundary = "eloogo_" + crypto.randomUUID().replace(/-/g, "");
  const text = input.textContent || input.htmlContent.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const quoteName = (value: string) => '"' + clean(value, 120).replace(/["\\]/g, "\\$&") + '"';
  const headers = [
    "From: " + quoteName(input.sender.name || "ElooGo") + " <" + senderEmail + ">",
    "To: <" + input.to.trim() + ">",
    "Subject: " + encodeHeader(input.subject),
    "MIME-Version: 1.0",
    'Content-Type: multipart/mixed; boundary="' + boundary + '"',
  ];
  const replyTo = input.replyTo?.email || input.sender.email;
  if (validEmail(replyTo)) headers.push("Reply-To: " + (input.replyTo?.name ? quoteName(input.replyTo.name) + " <" + replyTo + ">" : replyTo));
  for (const [name, value] of Object.entries(input.headers || {})) {
    if (/^[A-Za-z0-9-]{1,60}$/.test(name) && !/[\r\n]/.test(value)) headers.push(name + ": " + value.slice(0, 500));
  }
  const parts = [
    "--" + boundary,
    'Content-Type: multipart/alternative; boundary="eloogo_alt"',
    "",
    "--eloogo_alt",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrapBase64(toBase64(new TextEncoder().encode(text))),
    "--eloogo_alt",
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrapBase64(toBase64(new TextEncoder().encode(input.htmlContent))),
    "--eloogo_alt--",
  ];
  for (const file of input.attachment || []) {
    const name = clean(file.name || "attachment", 180).replace(/["\\]/g, "_");
    const type = /^[A-Za-z0-9.+-]+\/[A-Za-z0-9.+-]+$/.test(file.type || "") ? file.type! : "application/octet-stream";
    parts.push(
      "--" + boundary,
      'Content-Type: ' + type + '; name="' + name + '"',
      'Content-Disposition: attachment; filename="' + name + '"',
      "Content-Transfer-Encoding: base64",
      "",
      wrapBase64(file.content.replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/=]/g, "")),
    );
  }
  parts.push("--" + boundary + "--");
  return toBase64(new TextEncoder().encode(headers.join("\r\n") + "\r\n\r\n" + parts.join("\r\n")))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
let cachedGmailToken: { value: string; expiresAt: number } | undefined;

async function getGmailAccessToken(): Promise<string> {
  const clientId = process.env.GMAIL_CLIENT_ID || "";
  const clientSecret = process.env.GMAIL_CLIENT_SECRET || "";
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN || "";
  if (!clientId || !clientSecret || !refreshToken) throw new Error("Gmail OAuth credentials are not configured");
  if (cachedGmailToken && cachedGmailToken.expiresAt > Date.now() + 60_000) return cachedGmailToken.value;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    signal: timeout(),
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
  });
  const body = await response.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error_description?: string; error?: string };
  if (!response.ok || !body.access_token) throw new Error(`Gmail OAuth token refresh failed: ${body.error_description || body.error || response.status}`);
  cachedGmailToken = { value: body.access_token, expiresAt: Date.now() + Math.max(60, body.expires_in || 3600) * 1000 };
  return body.access_token;
}

async function sendGmail(input: EmailInput): Promise<EmailResult> {
  const senderEmail = (process.env.GMAIL_SENDER_EMAIL || "").trim();
  if (!senderEmail || !validEmail(senderEmail)) return { ok: false, error: "Gmail sender address is not configured", provider: "gmail" };
  let token: string;
  try {
    token = await getGmailAccessToken();
  } catch (error) {
    return { ok: false, status: 401, error: error instanceof Error ? error.message.slice(0, 500) : "Gmail OAuth authentication failed", provider: "gmail" };
  }
  let response: Response;
  try {
    response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      signal: timeout(),
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify({ raw: buildGmailRaw(input, senderEmail) }),
    });
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message.slice(0, 500) : "Gmail send outcome unknown", provider: "gmail", ambiguous: true };
  }
  const body = await response.json().catch(() => ({})) as { id?: string; error?: { message?: string } };
  if (!response.ok || !body.id) {
    return { ok: false, status: response.status, error: String(body.error?.message || "Gmail delivery failed").slice(0, 500), provider: "gmail" };
  }
  return { ok: true, id: body.id, provider: "gmail" };
}

async function sendSendpository(input: EmailInput): Promise<EmailResult> {
  const key = process.env.SENDPOSITORY_API_KEY || "";
  if (!key) return { ok: false, error: "Sendpository API key is not configured", provider: "sendpository" };
  const senderName = clean(input.sender.name || "ElooGo", 120).replace(/\\s+/g, " ");
  const senderEmail = input.sender.email.trim();
  const text = input.textContent || input.htmlContent.replace(/<[^>]*>/g, " ").replace(/\\s+/g, " ").trim();
  const idempotencyKey = (input.idempotencyKey || "eloogo-email-" + crypto.randomUUID()).slice(0, 200);
  const payload: Record<string, unknown> = {
    from: senderName + " <" + senderEmail + ">",
    to: [input.to.trim()],
    subject: clean(input.subject, 998),
    html: input.htmlContent,
    text,
  };
  const replyTo = input.replyTo?.email || input.sender.email;
  if (validEmail(replyTo)) payload.reply_to = [replyTo];
  if (input.headers && Object.keys(input.headers).length) payload.headers = input.headers;
  if (input.attachment?.length) {
    payload.attachments = input.attachment.map(file => ({
      filename: clean(file.name || "attachment", 180),
      content_type: /^[A-Za-z0-9.+-]+\\/[A-Za-z0-9.+-]+$/.test(file.type || "") ? file.type : "application/octet-stream",
      content: file.content.replace(/^data:[^;]+;base64,/i, "").replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/=]/g, ""),
    }));
  }
  let response: Response;
  try {
    response = await fetch("https://api.sendpository.com/v1/emails", {
      method: "POST",
      signal: timeout(),
      headers: {
        authorization: "Bearer " + key,
        accept: "application/json",
        "content-type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message.slice(0, 500) : "Sendpository send outcome unknown", provider: "sendpository", ambiguous: true };
  }
  const body = await response.json().catch(() => ({})) as { id?: string; error?: { type?: string; message?: string } };
  if (!response.ok || !body.id) {
    return { ok: false, status: response.status, error: String(body.error?.message || body.error?.type || "Sendpository delivery failed").slice(0, 500), provider: "sendpository" };
  }
  return { ok: true, id: body.id, provider: "sendpository" };
}
function retryable(result: EmailResult): boolean {
  return !result.ok && (result.status === undefined || [401, 403, 408, 425, 429].includes(result.status) || result.status >= 500);
}

async function enqueueRetry(input: EmailInput, last: EmailResult): Promise<EmailResult> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const idempotencyKey = input.idempotencyKey || "eloogo-email-" + crypto.randomUUID();
    const { disableQueue: _disableQueue, ...payload } = input;
    const { data, error } = await (supabaseAdmin as any).from("email_outbox").upsert({
      idempotency_key: idempotencyKey,
      recipient_email: input.to.trim().toLowerCase(),
      payload: { ...payload, idempotencyKey },
      status: "pending",
      attempts: 0,
      run_after: new Date(Date.now() + 30_000).toISOString(),
      last_http_status: last.ok ? null : last.status ?? null,
      last_error: last.ok ? null : last.error.slice(0, 500),
      updated_at: new Date().toISOString(),
    }, { onConflict: "idempotency_key", ignoreDuplicates: true }).select("id").maybeSingle();
    if (error) throw error;
    let queueId = data?.id as string | undefined;
    if (!queueId) {
      const existing = await (supabaseAdmin as any).from("email_outbox").select("id").eq("idempotency_key", idempotencyKey).maybeSingle();
      queueId = existing.data?.id;
    }
    if (!queueId) throw new Error("Email outbox row was not returned");
    return { ok: true, id: queueId, provider: "queued" };
  } catch (error) {
    console.error("[email-gateway] retry enqueue failed", error);
    return last;
  }
}

/**
 * Brevo is primary, Gmail is the second relay, and Sendpository is the third.
 * Ambiguous send timeouts are queued instead of failing over to avoid duplicate delivery.
 */
export async function sendEmail(input: EmailInput): Promise<EmailResult> {
  if (!validEmail(input.sender.email.trim()) || !validEmail(input.to.trim())) {
    return { ok: false, error: "Invalid sender or recipient email address" };
  }
  const key = process.env.BREVO_API_KEY || "";
  let result: EmailResult;
  if (!key) {
    result = { ok: false, error: "Brevo API key is not configured", provider: "brevo" };
  } else {
    try {
      result = await sendBrevo(input, key);
    } catch {
      // The request may have reached Brevo even though the response was lost.
      return input.disableQueue ? { ok: false, error: "Brevo network error or timeout", provider: "brevo" } : enqueueRetry(input, { ok: false, error: "Brevo network error or timeout", provider: "brevo" });
    }
  }
  if (result.ok) return result;
  if (!retryable(result)) return result;

  // Do not fail over after an ambiguous Brevo network timeout: it may have accepted the message.
  const gmailResult = await sendGmail(input);
  if (gmailResult.ok) return gmailResult;
  if (gmailResult.ambiguous) {
    const failed = { ...result, error: "Brevo: " + result.error + "; Gmail: send outcome unknown" };
    return input.disableQueue ? failed : enqueueRetry(input, failed);
  }

  const sendpositoryResult = await sendSendpository(input);
  if (sendpositoryResult.ok) return sendpositoryResult;
  if (sendpositoryResult.ambiguous) {
    const failed = { ...result, error: "Brevo: " + result.error + "; Gmail: " + gmailResult.error + "; Sendpository: send outcome unknown" };
    return input.disableQueue ? failed : enqueueRetry(input, failed);
  }

  console.error("[email-gateway] fallback providers failed", {
    gmailStatus: gmailResult.status, gmailError: gmailResult.error,
    sendpositoryStatus: sendpositoryResult.status, sendpositoryError: sendpositoryResult.error,
  });
  const finalError = {
    ...result,
    error: "Brevo: " + result.error + "; Gmail: " + gmailResult.error + "; Sendpository: " + sendpositoryResult.error,
  };
  return input.disableQueue ? finalError : enqueueRetry(input, finalError);
}
export function getTenantSenderAddress(slug: string): string {
  const localPart = String(slug || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "").replace(/^-+|-+$/g, "").slice(0, 64);
  return `${localPart || "no-reply"}@em.eloogo.app`;
}

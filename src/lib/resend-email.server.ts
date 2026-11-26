export type ResendAttachment = { name: string; content: string; type?: string };
export type ResendEmailInput = {
  to: string;
  subject: string;
  htmlContent: string;
  textContent?: string;
  sender: { name: string; email: string };
  replyTo?: { name?: string; email: string };
  attachment?: ResendAttachment[];
  headers?: Record<string, string>;
  idempotencyKey?: string;
};
export type ResendEmailResult =
  | { ok: true; id: string }
  | { ok: false; status?: number; error: string };

type ProviderOutcome =
  | { kind: "accepted"; id: string }
  | { kind: "rejected"; status?: number; error: string }
  | { kind: "uncertain"; error: string };

function cleanHeader(value: string, max: number) {
  return value.replace(/[\r\n<>"]/g, " ").trim().slice(0, max);
}
function validEmail(value: string) {
  return /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value.trim());
}
function base64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + 0x8000, bytes.length)));
  }
  return btoa(binary);
}
function base64Utf8(value: string) { return base64(new TextEncoder().encode(value)); }
function base64Url(bytes: Uint8Array) { return base64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, ""); }
function safeText(input: ResendEmailInput) {
  return input.textContent || input.htmlContent.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}
async function stableIdempotencyKey(input: ResendEmailInput) {
  if (input.idempotencyKey) return input.idempotencyKey.slice(0, 240);
  const value = [input.to.trim().toLowerCase(), input.subject, input.htmlContent, safeText(input)].join("\n");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return "eloogo-email-" + Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function fromHeader(name: string, email: string) {
  return cleanHeader(name || "ElooGo", 120) + " <" + email.trim() + ">";
}
async function responseError(response: Response) {
  const raw = await response.text().catch(() => "");
  try {
    const parsed = JSON.parse(raw) as { message?: string; error?: string; code?: string; error_description?: string };
    return String(parsed.message || parsed.error_description || parsed.error || parsed.code || raw || "provider_rejected").slice(0, 500);
  } catch { return (raw || "provider_rejected").slice(0, 500); }
}

async function sendBrevo(input: ResendEmailInput, idempotencyKey: string): Promise<ProviderOutcome> {
  const apiKey = process.env["BREVO_API_KEY"];
  if (!apiKey) return { kind: "rejected", error: "BREVO_API_KEY is not configured" };
  const senderEmail = input.sender.email.trim();
  const recipient = input.to.trim();
  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": apiKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: { name: cleanHeader(input.sender.name || "ElooGo", 120), email: senderEmail },
        to: [{ email: recipient }],
        subject: cleanHeader(input.subject, 250),
        htmlContent: input.htmlContent,
        textContent: safeText(input),
        ...(input.replyTo ? { replyTo: { email: input.replyTo.email.trim(), ...(input.replyTo.name ? { name: cleanHeader(input.replyTo.name, 120) } : {}) } } : {}),
        ...(input.attachment?.length ? { attachment: input.attachment.map((file) => ({ name: cleanHeader(file.name, 180), content: file.content })) } : {}),
        headers: { ...(input.headers || {}), "X-Mailin-customID": idempotencyKey.slice(0, 100) },
      }),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json().catch(() => ({})) as { messageId?: string; messageIds?: string[] };
    if (!response.ok) return { kind: "rejected", status: response.status, error: await responseError(new Response(JSON.stringify(result))) };
    return { kind: "accepted", id: String(result.messageId || result.messageIds?.[0] || "brevo-accepted") };
  } catch (error) {
    // A timeout after the request was sent has an unknown delivery outcome.
    return { kind: "uncertain", error: error instanceof Error ? error.message : "brevo_network_error" };
  }
}

function buildGmailRaw(input: ResendEmailInput, senderEmail: string) {
  const boundary = "eloogo_" + crypto.randomUUID().replace(/-/g, "");
  const alt = boundary + "_alt";
  const headers = [
    "From: " + fromHeader(input.sender.name, senderEmail),
    "To: " + input.to.trim(),
    "Subject: =?UTF-8?B?" + base64Utf8(cleanHeader(input.subject, 250)) + "?=",
    "MIME-Version: 1.0",
    "Content-Type: multipart/mixed; boundary=\"" + boundary + "\"",
    ...(input.replyTo ? ["Reply-To: " + input.replyTo.email.trim()] : []),
    ...Object.entries(input.headers || {}).map(([key, value]) => cleanHeader(key, 60) + ": " + cleanHeader(value, 500)),
  ];
  const parts = [
    "--" + boundary,
    "Content-Type: multipart/alternative; boundary=\"" + alt + "\"",
    "",
    "--" + alt,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    base64Utf8(safeText(input)),
    "--" + alt,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    base64Utf8(input.htmlContent),
    "--" + alt + "--",
  ];
  for (const file of input.attachment || []) {
    parts.push(
      "--" + boundary,
      "Content-Type: " + (file.type || "application/octet-stream") + "; name=\"" + cleanHeader(file.name, 180) + "\"",
      "Content-Disposition: attachment; filename=\"" + cleanHeader(file.name, 180) + "\"",
      "Content-Transfer-Encoding: base64",
      "",
      file.content.replace(/\\s/g, ""),
    );
  }
  parts.push("--" + boundary + "--", "");
  return base64Url(new TextEncoder().encode(headers.join("\r\n") + "\r\n\r\n" + parts.join("\r\n")));
}

async function sendGmail(input: ResendEmailInput): Promise<ProviderOutcome> {
  const clientId = process.env["GMAIL_CLIENT_ID"];
  const clientSecret = process.env["GMAIL_CLIENT_SECRET"];
  const refreshToken = process.env["GMAIL_REFRESH_TOKEN"];
  const senderEmail = process.env["GMAIL_SENDER_EMAIL"];
  if (!clientId || !clientSecret || !refreshToken || !senderEmail || !validEmail(senderEmail)) {
    return { kind: "rejected", error: "Gmail OAuth credentials are not fully configured" };
  }
  let accessToken = "";
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
      signal: AbortSignal.timeout(10000),
    });
    if (!tokenResponse.ok) return { kind: "rejected", status: tokenResponse.status, error: await responseError(tokenResponse) };
    const tokenData = await tokenResponse.json() as { access_token?: string };
    accessToken = tokenData.access_token || "";
    if (!accessToken) return { kind: "rejected", error: "Gmail OAuth returned no access token" };
  } catch (error) {
    return { kind: "rejected", error: error instanceof Error ? error.message : "gmail_oauth_unavailable" };
  }
  try {
    const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
      body: JSON.stringify({ raw: buildGmailRaw(input, senderEmail) }),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json().catch(() => ({})) as { id?: string; error?: { message?: string } };
    if (!response.ok || !result.id) return { kind: "rejected", status: response.status, error: result.error?.message || "Gmail rejected the message" };
    return { kind: "accepted", id: result.id };
  } catch (error) {
    return { kind: "uncertain", error: error instanceof Error ? error.message : "gmail_delivery_status_unknown" };
  }
}

async function sendSendpository(input: ResendEmailInput, idempotencyKey: string): Promise<ProviderOutcome> {
  const apiKey = process.env["SENDPOSITORY_API_KEY"];
  if (!apiKey) return { kind: "rejected", error: "SENDPOSITORY_API_KEY is not configured" };
  const senderEmail = input.sender.email.trim().toLowerCase().endsWith("@mail.eloogo.app")
    ? input.sender.email.trim()
    : "no-reply@mail.eloogo.app";
  const payload = {
    from: fromHeader(input.sender.name, senderEmail),
    to: [input.to.trim()],
    subject: cleanHeader(input.subject, 998),
    html: input.htmlContent,
    text: safeText(input),
    ...(input.replyTo ? { reply_to: [input.replyTo.email.trim()] } : {}),
    ...(input.headers && Object.keys(input.headers).length ? { headers: input.headers } : {}),
    ...(input.attachment?.length ? { attachments: input.attachment.map((file) => ({ filename: cleanHeader(file.name, 180), content_type: file.type || "application/octet-stream", content: file.content })) } : {}),
  };
  try {
    const response = await fetch("https://api.sendpository.com/v1/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json().catch(() => ({})) as { id?: string; error?: { message?: string } };
    if (!response.ok || !result.id) return { kind: "rejected", status: response.status, error: result.error?.message || "Sendpository rejected the message" };
    return { kind: "accepted", id: result.id };
  } catch (error) {
    return { kind: "uncertain", error: error instanceof Error ? error.message : "sendpository_delivery_status_unknown" };
  }
}

/**
 * ElooGo's single outbound email gateway.
 * Priority: Brevo -> Gmail OAuth -> Sendpository.
 * A provider's explicit rejection triggers the next provider. A network failure
 * after a send request is ambiguous, so failover stops to prevent duplicate OTPs.
 */
export async function sendResendEmail(input: ResendEmailInput): Promise<ResendEmailResult> {
  const senderEmail = input.sender.email.trim();
  const recipient = input.to.trim();
  if (!validEmail(senderEmail) || !validEmail(recipient))
    return { ok: false, error: "Invalid sender or recipient email address" };

  const key = await stableIdempotencyKey(input);
  const providers: Array<[string, () => Promise<ProviderOutcome>]> = [
    ["Brevo", () => sendBrevo(input, key)],
    ["Gmail", () => sendGmail(input)],
    ["Sendpository", () => sendSendpository(input, key)],
  ];
  const failures: string[] = [];
  for (const [provider, send] of providers) {
    const result = await send();
    if (result.kind === "accepted") {
      if (failures.length) console.warn("ElooGo email failover delivered", { provider, previousProviders: failures });
      return { ok: true, id: result.id };
    }
    if (result.kind === "uncertain") {
      console.error("ElooGo email delivery outcome is uncertain; failover stopped to prevent duplicate delivery", { provider, error: result.error });
      return { ok: false, error: "Delivery status is unknown; automatic failover was stopped to avoid duplicate messages" };
    }
    failures.push(provider + ": " + result.error);
    console.error("ElooGo email provider rejected message", { provider, status: result.status, error: result.error });
  }
  return { ok: false, error: failures.join(" | ").slice(0, 1000) || "All email providers failed" };
}

/** Legacy alias retained so existing SaaS call sites use the centralized failover gateway. */
export const sendEmail = sendResendEmail;

/** Use the dedicated verified tenant mail subdomain. Tenant branding stays in the From display name; replies go to the tenant's configured address. */
export function getTenantSenderAddress(slug: string): string {
  const localPart = String(slug || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return `${localPart || "no-reply"}@mail.eloogo.app`;
}

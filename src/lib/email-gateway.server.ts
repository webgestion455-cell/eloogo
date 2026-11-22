export type EmailAttachment = { name: string; content: string; type?: string };
export type EmailInput = {
  to: string; subject: string; htmlContent: string; textContent?: string;
  sender: { name: string; email: string }; replyTo?: { name?: string; email: string };
  attachment?: EmailAttachment[]; headers?: Record<string, string>; idempotencyKey?: string; disableQueue?: boolean;
};
export type EmailResult = { ok: true; id: string; provider?: "brevo" | "ses" | "queued" } |
  { ok: false; status?: number; error: string; provider?: "brevo" | "ses" };

const clean = (value: string, max: number) => value.replace(/[\r\n<>"]/g, " ").trim().slice(0, max);
const validEmail = (value: string) => /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value);
const timeout = () => AbortSignal.timeout(18_000);
const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (value: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
const hmac = async (key: ArrayBuffer | Uint8Array, value: string) => {
  const imported = await crypto.subtle.importKey("raw", key instanceof Uint8Array ? key : new Uint8Array(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", imported, new TextEncoder().encode(value)));
};
async function sendBrevo(input: EmailInput, key: string): Promise<EmailResult> {
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST", signal: timeout(),
    headers: { "api-key": key, accept: "application/json", "content-type": "application/json",
      ...(input.idempotencyKey ? { "idempotency-key": input.idempotencyKey.slice(0, 128) } : {}) },
    body: JSON.stringify({
      sender: { name: clean(input.sender.name || "ElooGo", 120), email: input.sender.email.trim() },
      to: [{ email: input.to.trim() }], subject: clean(input.subject, 250), htmlContent: input.htmlContent,
      textContent: input.textContent || input.htmlContent.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(),
      ...(input.replyTo ? { replyTo: { email: input.replyTo.email.trim(), ...(input.replyTo.name ? { name: clean(input.replyTo.name, 120) } : {}) } } : {}),
      ...(input.attachment?.length ? { attachment: input.attachment.map(file => ({ name: clean(file.name, 180), content: file.content })) } : {}),
      ...(input.headers && Object.keys(input.headers).length ? { headers: input.headers } : {}),
    }),
  });
  const body = await response.json().catch(() => ({})) as { messageId?: string; message?: string; code?: string };
  if (!response.ok || !body.messageId) return { ok: false, status: response.status, error: String(body.message || body.code || "Brevo delivery failed").slice(0, 500), provider: "brevo" };
  return { ok: true, id: body.messageId, provider: "brevo" };
}
async function sendSes(input: EmailInput, env: { accessKey: string; secretKey: string; region: string }): Promise<EmailResult> {
  const host = `email.${env.region}.amazonaws.com`;
  const path = "/v2/email/outbound-emails";
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const attachments = (input.attachment || []).map(file => ({
    RawContent: file.content, FileName: clean(file.name, 180),
    ContentType: file.type || "application/octet-stream", ContentDisposition: "ATTACHMENT", ContentTransferEncoding: "BASE64",
  }));
  const body = JSON.stringify({
    FromEmailAddress: `${clean(input.sender.name || "ElooGo", 120)} <${input.sender.email.trim()}>`,
    Destination: { ToAddresses: [input.to.trim()] },
    ...(input.replyTo ? { ReplyToAddresses: [input.replyTo.email.trim()] } : {}),
    Content: { Simple: {
      Subject: { Data: clean(input.subject, 250), Charset: "UTF-8" },
      Body: {
        Html: { Data: input.htmlContent, Charset: "UTF-8" },
        Text: { Data: input.textContent || input.htmlContent.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(), Charset: "UTF-8" },
      },
      ...(attachments.length ? { Attachments: attachments } : {}),
      ...(input.headers && Object.keys(input.headers).length ? { Headers: Object.entries(input.headers).map(([Name, Value]) => ({ Name, Value })) } : {}),
    } },
    ...(input.idempotencyKey ? { EmailTags: [{ Name: "eloogo_idempotency", Value: input.idempotencyKey.slice(0, 256) }] } : {}),
  });
  const payloadHash = await sha256(body);
  const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = ["POST", path, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${date}/${env.region}/ses/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, await sha256(canonicalRequest)].join("\n");
  const kDate = await hmac(new TextEncoder().encode("AWS4" + env.secretKey), date);
  const kRegion = await hmac(kDate, env.region);
  const kService = await hmac(kRegion, "ses");
  const kSigning = await hmac(kService, "aws4_request");
  const signature = hex(await crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", kSigning, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), new TextEncoder().encode(stringToSign)));
  const response = await fetch(`https://${host}${path}`, {
    method: "POST", signal: timeout(),
    headers: { "content-type": "application/json", "x-amz-date": amzDate, "x-amz-content-sha256": payloadHash,
      authorization: `AWS4-HMAC-SHA256 Credential=${env.accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}` },
    body,
  });
  const responseText = await response.text();
  let data: any = {};
  try { data = responseText ? JSON.parse(responseText) : {}; } catch { data = {}; }
  if (!response.ok) return { ok: false, status: response.status, error: String(data.message || data.Message || responseText || "Amazon SES send failed").slice(0, 500), provider: "ses" };
  return { ok: true, id: String(data.MessageId || data.messageId || input.idempotencyKey || crypto.randomUUID()), provider: "ses" };
}
function retryable(result: EmailResult): boolean {
  return !result.ok && (result.status === undefined || [401, 408, 425, 429].includes(result.status) || result.status >= 500);
}
async function enqueueRetry(input: EmailInput, last: EmailResult): Promise<EmailResult> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const idempotencyKey = input.idempotencyKey || "eloogo-email-" + crypto.randomUUID();
    const { disableQueue: _disableQueue, ...payload } = input;
    const { data, error } = await (supabaseAdmin as any).from("email_outbox").upsert({
      idempotency_key: idempotencyKey, recipient_email: input.to.trim().toLowerCase(),
      payload: { ...payload, idempotencyKey }, status: "pending", attempts: 0,
      run_after: new Date(Date.now() + 30_000).toISOString(),
      last_http_status: last.ok ? null : last.status ?? null, last_error: last.ok ? null : last.error.slice(0, 500),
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
/** Brevo is primary; Amazon SES is the secondary transactional provider. */
export async function sendEmail(input: EmailInput): Promise<EmailResult> {
  if (!validEmail(input.sender.email.trim()) || !validEmail(input.to.trim())) return { ok: false, error: "Invalid sender or recipient email address" };
  const brevoKey = process.env.BREVO_API_KEY || "";
  const ses = {
    accessKey: process.env.AWS_ACCESS_KEY_ID || "",
    secretKey: process.env.AWS_SECRET_ACCESS_KEY || "",
    region: process.env.AWS_REGION || "",
  };
  const hasSes = Boolean(ses.accessKey && ses.secretKey && /^[a-z]{2}(-gov)?-[a-z]+-\\d$/.test(ses.region));
  if (!brevoKey && !hasSes) return { ok: false, error: "No email provider is configured" };
  const order = process.env.EMAIL_PRIMARY_PROVIDER === "ses" ? ["ses", "brevo"] as const : ["brevo", "ses"] as const;
  let last: EmailResult = { ok: false, error: "No configured provider available" };
  for (const provider of order) {
    if (provider === "brevo" && !brevoKey) continue;
    if (provider === "ses" && !hasSes) continue;
    try { last = provider === "brevo" ? await sendBrevo(input, brevoKey) : await sendSes(input, ses); }
    catch { last = { ok: false, error: provider + " network error or timeout", provider }; }
    if (last.ok) return last;
    // Never bypass a provider-side 403 policy or account restriction automatically.
    if (!retryable(last)) return last;
  }
  return input.disableQueue ? last : enqueueRetry(input, last);
}
export function getTenantSenderAddress(slug: string): string {
  const localPart = String(slug || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "").replace(/^-+|-+$/g, "").slice(0, 64);
  return `${localPart || "no-reply"}@em.eloogo.app`;
}

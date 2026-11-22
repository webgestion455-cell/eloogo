import type { EmailInput, EmailResult } from "@/lib/email-gateway.types";

export type EmailAttachment = { name: string; content: string; type?: string };
export type EmailInput = {
  to: string;
  subject: string;
  htmlContent: string;
  textContent?: string;
  sender: { name: string; email: string };
  replyTo?: { name?: string; email: string };
  attachment?: EmailAttachment[];
  headers?: Record<string, string>;
  idempotencyKey?: string;
  /** Internal only: queue workers set this to avoid recursively enqueueing. */
  disableQueue?: boolean;
};
export type EmailResult = { ok: true; id: string; provider?: "brevo" | "postmark" | "queued" } |
  { ok: false; status?: number; error: string; provider?: "brevo" | "postmark" };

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
  if (!response.ok || !body.messageId) return { ok: false, status: response.status, error: String(body.message || body.code || "Brevo delivery failed").slice(0, 500), provider: "brevo" };
  return { ok: true, id: body.messageId, provider: "brevo" };
}

async function sendPostmark(input: EmailInput, key: string): Promise<EmailResult> {
  const response = await fetch("https://api.postmarkapp.com/email", {
    method: "POST",
    signal: timeout(),
    headers: { "X-Postmark-Server-Token": key, accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({
      From: clean(input.sender.name || "ElooGo", 120) + " <" + input.sender.email.trim() + ">",
      To: input.to.trim(),
      Subject: clean(input.subject, 250),
      HtmlBody: input.htmlContent,
      TextBody: input.textContent || input.htmlContent.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(),
      ...(input.replyTo ? { ReplyTo: input.replyTo.email.trim() } : {}),
      ...(input.attachment?.length ? { Attachments: input.attachment.map(file => ({
        Name: clean(file.name, 180), Content: file.content, ContentType: file.type || "application/octet-stream",
      })) } : {}),
      ...(input.headers && Object.keys(input.headers).length ? {
        Headers: Object.entries(input.headers).map(([Name, Value]) => ({ Name, Value })),
      } : {}),
      ...(input.idempotencyKey ? { Metadata: { eloogo_idempotency_key: input.idempotencyKey.slice(0, 200) } } : {}),
    }),
  });
  const body = await response.json().catch(() => ({})) as { MessageID?: string; Message?: string; ErrorCode?: number };
  if (!response.ok || !body.MessageID) return { ok: false, status: response.status, error: String(body.Message || "Postmark delivery failed").slice(0, 500), provider: "postmark" };
  return { ok: true, id: body.MessageID, provider: "postmark" };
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

/** Provider-neutral outbound gateway: Postmark is preferred while Brevo's account is restricted. */
export async function sendEmail(input: EmailInput): Promise<EmailResult> {
  const recipient = input.to.trim();
  const senderEmail = input.sender.email.trim();
  if (!validEmail(senderEmail) || !validEmail(recipient)) return { ok: false, error: "Invalid sender or recipient email address" };

  const keys = {
    brevo: process.env.BREVO_API_KEY || "",
    postmark: process.env.POSTMARK_SERVER_TOKEN || "",
  };
  if (!keys.brevo && !keys.postmark) return { ok: false, error: "No email provider is configured" };

  const preferred = process.env.EMAIL_PRIMARY_PROVIDER === "brevo" ? "brevo" : "postmark";
  const order = preferred === "brevo" ? ["brevo", "postmark"] as const : ["postmark", "brevo"] as const;
  let last: EmailResult = { ok: false, error: "No configured provider available" };

  for (const provider of order) {
    const key = keys[provider];
    if (!key) continue;
    try {
      last = provider === "brevo" ? await sendBrevo(input, key) : await sendPostmark(input, key);
    } catch {
      last = { ok: false, error: provider + " network error or timeout", provider };
    }
    if (last.ok) return last;
    // A 403 is a provider/account policy restriction; never bypass it automatically.
    if (!retryable(last)) return last;
  }
  return input.disableQueue ? last : enqueueRetry(input, last);
}

/** Tenant identity stays in the From display name; sender domain is authenticated by ElooGo. */
export function getTenantSenderAddress(slug: string): string {
  const localPart = String(slug || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "").replace(/^-+|-+$/g, "").slice(0, 64);
  return `${localPart || "no-reply"}@em.eloogo.app`;
}

export type EmailAttachment = { name: string; content: string; type?: string };
export type EmailInput = {
  to: string; subject: string; htmlContent: string; textContent?: string;
  sender: { name: string; email: string }; replyTo?: { name?: string; email: string };
  attachment?: EmailAttachment[]; headers?: Record<string, string>; idempotencyKey?: string; disableQueue?: boolean;
};
export type EmailResult =
  | { ok: true; id: string; provider: "brevo" | "queued" }
  | { ok: false; status?: number; error: string; provider?: "brevo" };

const clean = (value: string, max: number) => value.replace(/[\\r\\n<>"]/g, " ").trim().slice(0, max);
const validEmail = (value: string) => /^[^\\s<>@]+@[^\\s<>@]+\\.[^\\s<>@]+$/.test(value);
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
      textContent: input.textContent || input.htmlContent.replace(/<[^>]*>/g, " ").replace(/\\s+/g, " ").trim(),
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

function retryable(result: EmailResult): boolean {
  return !result.ok && (result.status === undefined || [408, 425, 429].includes(result.status) || result.status >= 500);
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

/** Brevo is the sole active transactional provider. */
export async function sendEmail(input: EmailInput): Promise<EmailResult> {
  if (!validEmail(input.sender.email.trim()) || !validEmail(input.to.trim())) {
    return { ok: false, error: "Invalid sender or recipient email address" };
  }
  const key = process.env.BREVO_API_KEY || "";
  if (!key) return { ok: false, error: "Brevo API key is not configured" };
  let result: EmailResult;
  try {
    result = await sendBrevo(input, key);
  } catch {
    result = { ok: false, error: "Brevo network error or timeout", provider: "brevo" };
  }
  if (result.ok || input.disableQueue || !retryable(result)) return result;
  return enqueueRetry(input, result);
}

export function getTenantSenderAddress(slug: string): string {
  const localPart = String(slug || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "").replace(/^-+|-+$/g, "").slice(0, 64);
  return `${localPart || "no-reply"}@em.eloogo.app`;
}

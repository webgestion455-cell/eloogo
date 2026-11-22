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
};
export type EmailResult =
  | { ok: true; id: string }
  | { ok: false; status?: number; error: string };

function cleanHeader(value: string, max: number) {
  return value.replace(/[\\r\\n<>"]/g, " ").trim().slice(0, max);
}
function validEmail(value: string) {
  return /^[^\\s<>@]+@[^\\s<>@]+\\.[^\\s<>@]+$/.test(value);
}
function wait(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
function retryDelay(response: Response | null, attempt: number) {
  const retryAfter = response?.headers.get("retry-after");
  const seconds = retryAfter ? Number(retryAfter) : NaN;
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(2000, seconds * 1000);
  return Math.min(2000, 400 * 2 ** attempt);
}

/** Server-side Sendpository delivery with bounded retries for transient failures. */
export async function sendEmail(input: EmailInput): Promise<EmailResult> {
  const apiKey = process.env.SENDPOSITORY_API_KEY || "";
  if (!apiKey) return { ok: false, error: "Sendpository API key is not configured" };

  const senderEmail = input.sender.email.trim();
  const recipient = input.to.trim();
  if (!validEmail(senderEmail) || !validEmail(recipient))
    return { ok: false, error: "Invalid sender or recipient email address" };

  const senderName = cleanHeader(input.sender.name || "ElooGo", 120);
  const payload = {
    from: senderName + " <" + senderEmail + ">",
    to: [recipient],
    subject: cleanHeader(input.subject, 250),
    html: input.htmlContent,
    text: input.textContent || input.htmlContent.replace(/<[^>]*>/g, " ").replace(/\\s+/g, " ").trim(),
    ...(input.replyTo ? { reply_to: [input.replyTo.email.trim()] } : {}),
    ...(input.attachment?.length ? {
      attachments: input.attachment.map(file => ({
        filename: cleanHeader(file.name, 180),
        content: file.content,
        content_type: file.type || "application/octet-stream",
      })),
    } : {}),
    ...(input.headers && Object.keys(input.headers).length ? { headers: input.headers } : {}),
  };

  // Reuse one key for every attempt so a provider-side timeout cannot create duplicates.
  const idempotencyKey = input.idempotencyKey || "eloogo-email-" + crypto.randomUUID();
  let lastStatus: number | undefined;
  let lastError = "Sendpository email delivery failed";

  for (let attempt = 0; attempt < 3; attempt++) {
    let response: Response | null = null;
    try {
      response = await fetch("https://api.sendpository.com/v1/emails", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + apiKey,
          Accept: "application/json",
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey.slice(0, 256),
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(20000),
      });
      const raw = await response.text();
      let result: { id?: string; error?: { type?: string; message?: string } } = {};
      try { result = raw ? JSON.parse(raw) : {}; } catch { /* preserve HTTP status without exposing response HTML */ }

      if (response.ok && result.id) return { ok: true, id: result.id };

      lastStatus = response.status;
      const errorType = result.error?.type || "";
      lastError = [errorType, result.error?.message].filter(Boolean).join(": ") ||
        (response.ok ? "Sendpository returned success without a message ID" : "Sendpository email delivery failed");

      const transient = response.status === 429 || response.status >= 500;
      console.error("Sendpository email delivery failed", {
        status: response.status,
        type: errorType || undefined,
        attempt: attempt + 1,
        idempotencyKey,
      });
      if (!transient || attempt === 2) break;
      await wait(retryDelay(response, attempt));
    } catch (error) {
      lastError = error instanceof Error ? error.message.slice(0, 300) : "Sendpository network request failed";
      console.error("Sendpository email request failed", {
        attempt: attempt + 1,
        error: lastError,
        idempotencyKey,
      });
      if (attempt === 2) break;
      await wait(retryDelay(null, attempt));
    }
  }
  return { ok: false, status: lastStatus, error: lastError.slice(0, 500) };
}

/** Tenant identity remains in the From display name; replies are routed to ElooGo. */
export function getTenantSenderAddress(slug: string): string {
  const localPart = String(slug || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return `${localPart || "no-reply"}@mail.eloogo.app`;
}

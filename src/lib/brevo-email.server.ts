export type BrevoAttachment = { name: string; content: string };

export type BrevoEmailInput = {
  to: string;
  subject: string;
  htmlContent: string;
  textContent?: string;
  sender: { name: string; email: string };
  replyTo?: { name?: string; email: string };
  attachment?: BrevoAttachment[];
  headers?: Record<string, string>;
  idempotencyKey?: string;
};

export type BrevoEmailResult =
  | { ok: true; id: string | null }
  | { ok: false; status?: number; error: string };

function cleanHeader(value: string, max: number) {
  return value.replace(/[\\r\\n<>"]/g, " ").trim().slice(0, max);
}

export async function sendBrevoEmail(input: BrevoEmailInput): Promise<BrevoEmailResult> {
  const apiKey = process.env["BREVO_API_KEY"];
  if (!apiKey) return { ok: false, error: "BREVO_API_KEY is not configured" };

  const senderEmail = input.sender.email.trim();
  const recipient = input.to.trim();
  const validEmail = (value: string) => /^[^\\s<>@]+@[^\\s<>@]+\\.[^\\s<>@]+$/.test(value);
  if (!validEmail(senderEmail) || !validEmail(recipient)) {
    return { ok: false, error: "Invalid sender or recipient email address" };
  }

  const headers = { ...(input.headers || {}) };
  if (input.idempotencyKey) headers.IdempotencyKey = input.idempotencyKey;

  const payload = {
    sender: { name: cleanHeader(input.sender.name || "ElooGo", 120), email: senderEmail },
    to: [{ email: recipient }],
    subject: cleanHeader(input.subject, 250),
    htmlContent: input.htmlContent,
    ...(input.textContent ? { textContent: input.textContent } : {}),
    ...(input.replyTo ? { replyTo: { ...(input.replyTo.name ? { name: cleanHeader(input.replyTo.name, 120) } : {}), email: input.replyTo.email.trim() } } : {}),
    ...(input.attachment?.length ? { attachment: input.attachment } : {}),
    ...(Object.keys(headers).length ? { headers } : {}),
  };

  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": apiKey, accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json().catch(() => ({})) as { messageId?: string; message?: string; code?: string };
    if (!response.ok) {
      console.error("Brevo transactional email error:", { status: response.status, code: result.code, message: result.message });
      return { ok: false, status: response.status, error: result.message || result.code || "Brevo email delivery failed" };
    }
    return { ok: true, id: result.messageId || null };
  } catch (error) {
    console.error("Brevo transactional email request failed:", error);
    return { ok: false, error: "Brevo email request failed" };
  }
}

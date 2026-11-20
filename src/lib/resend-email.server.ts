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

function cleanHeader(value: string, max: number) {
  return value.replace(/[\r\n<>"]/g, " ").trim().slice(0, max);
}

function validEmail(value: string) {
  return /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value);
}

export async function sendResendEmail(input: ResendEmailInput): Promise<ResendEmailResult> {
  const apiKey = process.env["RESEND_API_KEY"];
  if (!apiKey) return { ok: false, error: "Resend API key is not configured" };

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
    text: input.textContent || input.htmlContent.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(),
    ...(input.replyTo ? { reply_to: input.replyTo.email.trim() } : {}),
    ...(input.attachment?.length ? {
      attachments: input.attachment.map(file => ({
        filename: cleanHeader(file.name, 180),
        content: file.content,
        content_type: file.type || "application/octet-stream",
      })),
    } : {}),
    ...(input.headers && Object.keys(input.headers).length ? { headers: input.headers } : {}),
  };

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + apiKey,
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(input.idempotencyKey ? { "Idempotency-Key": input.idempotencyKey.slice(0, 256) } : {}),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000),
    });
    const result = await response.json().catch(() => ({})) as {
      id?: string;
      message?: string;
      name?: string;
      error?: string;
    };
    if (!response.ok || !result.id) {
      const detail = result.message || result.error || "Resend email delivery failed";
      console.error("Resend email delivery failed", { status: response.status, name: result.name });
      return { ok: false, status: response.status, error: detail.slice(0, 500) };
    }
    return { ok: true, id: result.id };
  } catch (error) {
    console.error("Resend email request failed", error);
    return { ok: false, error: "Resend email request failed" };
  }
}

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

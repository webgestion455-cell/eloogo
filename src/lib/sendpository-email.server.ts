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
  return value.replace(/[\r\n<>"]/g, " ").trim().slice(0, max);
}
function validEmail(value: string) {
  return /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value);
}

/** All ElooGo transactional email is sent server-side through Sendpository. */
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
    text: input.textContent || input.htmlContent.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(),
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

  try {
    const response = await fetch("https://api.sendpository.com/v1/emails", {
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
      error?: { type?: string; message?: string };
    };
    if (!response.ok || !result.id) {
      const detail = result.error?.message || result.error?.type || "Sendpository email delivery failed";
      console.error("Sendpository email delivery failed", { status: response.status, type: result.error?.type });
      return { ok: false, status: response.status, error: detail.slice(0, 500) };
    }
    return { ok: true, id: result.id };
  } catch (error) {
    console.error("Sendpository email request failed", error);
    return { ok: false, error: "Sendpository email request failed" };
  }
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

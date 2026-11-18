export type CloudflareAttachment = { name: string; content: string; type?: string };
export type CloudflareEmailInput = {
  to: string;
  subject: string;
  htmlContent: string;
  textContent?: string;
  sender: { name: string; email: string };
  replyTo?: { name?: string; email: string };
  attachment?: CloudflareAttachment[];
  headers?: Record<string, string>;
  idempotencyKey?: string;
};
export type CloudflareEmailResult =
  | { ok: true; id: string | null }
  | { ok: false; status?: number; error: string };

function cleanHeader(value: string, max: number) {
  return value.replace(/[\r\n<>"]/g, " ").trim().slice(0, max);
}

export async function sendCloudflareEmail(input: CloudflareEmailInput): Promise<CloudflareEmailResult> {
  const apiToken = process.env["CF_EMAIL_API_TOKEN"];
  const accountId = process.env["CLOUDFLARE_ACCOUNT_ID"];
  if (!apiToken || !accountId) return { ok: false, error: "Cloudflare Email Sending is not configured" };
  const senderEmail = input.sender.email.trim();
  const recipient = input.to.trim();
  const validEmail = (value: string) => /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value);
  if (!validEmail(senderEmail) || !validEmail(recipient)) return { ok: false, error: "Invalid sender or recipient email address" };

  const headers = { ...(input.headers || {}) };
  if (input.idempotencyKey) headers["X-ElooGo-Idempotency-Key"] = input.idempotencyKey.slice(0, 200);
  const payload = {
    from: { address: senderEmail, name: cleanHeader(input.sender.name || "ElooGo", 120) },
    to: [recipient],
    subject: cleanHeader(input.subject, 250),
    html: input.htmlContent,
    text: input.textContent || input.htmlContent.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(),
    ...(input.replyTo ? { reply_to: input.replyTo.email.trim() } : {}),
    ...(input.attachment?.length ? { attachments: input.attachment.map(file => ({
      filename: cleanHeader(file.name, 180), content: file.content,
      type: file.type || "application/octet-stream", disposition: "attachment",
    })) } : {}),
    ...(Object.keys(headers).length ? { headers } : {}),
  };
  try {
    const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(accountId) + "/email/sending/send", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiToken, Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000),
    });
    const result = await response.json().catch(() => ({})) as {
      success?: boolean; errors?: Array<{ code?: number; message?: string }>;
      result?: { message_id?: string; delivered?: string[]; queued?: string[]; permanent_bounces?: string[]; suppressed_recipients?: string[] };
    };
    if (!response.ok || result.success === false) {
      const detail = result.errors?.map(item => item.message || String(item.code || "")).filter(Boolean).join("; ");
      console.error("Cloudflare Email Sending failed", { status: response.status, errors: result.errors });
      return { ok: false, status: response.status, error: detail || "Cloudflare email delivery failed" };
    }
    const delivery = result.result;
    if (delivery?.permanent_bounces?.includes(recipient) || delivery?.suppressed_recipients?.includes(recipient)) {
      return { ok: false, status: 502, error: "Cloudflare could not deliver to the recipient" };
    }
    return { ok: true, id: delivery?.message_id || null };
  } catch (error) {
    console.error("Cloudflare Email Sending request failed", error);
    return { ok: false, error: "Cloudflare Email Sending request failed" };
  }
}

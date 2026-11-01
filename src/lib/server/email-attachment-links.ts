import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

type Scope = "platform" | "tenant";
const BUCKET = "email-attachments";

function base64url(value: string) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromBase64url(value: string) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}
async function hmac(value: string) {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("Attachment link signing secret is unavailable");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  return { key, signature: new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))) };
}
function hex(bytes: Uint8Array) { return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join(""); }

export async function createCustomerAttachmentLinks(messages: any[], scope: Scope) {
  return Promise.all(messages.map(async (message: any) => {
    if (message.sender_type !== "customer" || !Array.isArray(message.attachments)) return message;
    const attachments = await Promise.all(message.attachments.map(async (file: any) => {
      if (!file?.id || typeof file.storage_path !== "string") return file;
      const payload = base64url(JSON.stringify({ s: scope, c: message.conversation_id, m: message.id, a: String(file.id), t: scope === "tenant" ? message.tenant_id : undefined }));
      const { signature } = await hmac(payload);
      const token = payload + "." + hex(signature);
      return { ...file, email_url: "https://eloogo.app/api/email-attachment?token=" + encodeURIComponent(token) };
    }));
    return { ...message, attachments };
  }));
}

export async function resolveCustomerAttachmentToken(token: string) {
  if (token.length > 4096) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !/^[a-f0-9]{64}$/i.test(parts[1])) return null;
  const payload = parts[0];
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) return null;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const signature = Uint8Array.from(parts[1].match(/.{2}/g) || [], (byte) => parseInt(byte, 16));
  if (!(await crypto.subtle.verify("HMAC", key, signature, new TextEncoder().encode(payload)))) return null;
  let data: { s: Scope; c: string; m: string; a: string; t?: string };
  try { data = JSON.parse(fromBase64url(payload)); } catch { return null; }
  if (!["platform", "tenant"].includes(data.s) || !data.c || !data.m || !data.a) return null;
  const table = data.s === "platform" ? "platform_customer_email_messages" : "tenant_customer_email_messages";
  let query: any = db.from(table).select("id,conversation_id,tenant_id,sender_type,attachments").eq("id", data.m).eq("conversation_id", data.c).eq("sender_type", "customer");
  if (data.s === "tenant") {
    if (!data.t) return null;
    query = query.eq("tenant_id", data.t);
  }
  const { data: message, error } = await query.maybeSingle();
  if (error || !message || !Array.isArray(message.attachments)) return null;
  const attachment = message.attachments.find((item: any) => String(item?.id) === data.a && typeof item?.storage_path === "string");
  if (!attachment) return null;
  const expectedPrefix = data.s === "platform" ? "platform/eloogo/" + data.c + "/" : "tenant/" + data.t + "/" + data.c + "/";
  if (!attachment.storage_path.startsWith(expectedPrefix)) return null;
  const { data: signed, error: signError } = await db.storage.from(BUCKET).createSignedUrl(attachment.storage_path, 60 * 60, { download: attachment.filename || true });
  if (signError || !signed?.signedUrl) return null;
  return signed.signedUrl;
}

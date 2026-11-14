import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

export type StoredInboundAttachment = {
  id: string;
  filename: string;
  content_type: string;
  size: number;
  storage_path: string;
  is_image: boolean;
};

const BUCKET = "email-attachments";
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_TOTAL_BYTES = 25 * 1024 * 1024;
const SAFE_MIME = /^(image\/(png|jpeg|gif|webp|avif)|application\/(pdf|msword|octet-stream|vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet|presentationml\.presentation)|vnd\.ms-excel|vnd\.ms-powerpoint|vnd\.oasis\.opendocument\.(text|spreadsheet|presentation)|zip|rtf|json|xml|x-7z-compressed|x-rar-compressed|gzip|x-tar)|text\/(plain|csv)|audio\/(mpeg|mp4|wav|ogg)|video\/(mp4|webm))$/i;

function safeName(value: string) {
  return value.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120) || "piece-jointe";
}

export async function storeInboundEmailAttachments(emailId: string, scope: "platform" | "tenant", ownerId: string, conversationId: string): Promise<StoredInboundAttachment[]> {
  const response = await fetch("https://api.resend.com/emails/receiving/" + encodeURIComponent(emailId) + "/attachments?limit=100", {
    headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error("Resend attachments list failed: " + response.status);
  const payload = await response.json() as { data?: Array<{ id: string; filename?: string; content_type?: string; size?: number; download_url?: string }> };
  const files = payload.data || [];
  const stored: StoredInboundAttachment[] = [];
  let total = 0;
  for (const file of files) {
    const mime = String(file.content_type || "application/octet-stream").split(";")[0].trim().toLowerCase();
    const size = Number(file.size || 0);
    if (!file.id || !file.download_url || !/^https:\/\//i.test(file.download_url) || !SAFE_MIME.test(mime) || !Number.isFinite(size) || size <= 0 || size > MAX_FILE_BYTES || total + size > MAX_TOTAL_BYTES) continue;
    const download = await fetch(file.download_url, { signal: AbortSignal.timeout(20000) });
    if (!download.ok) throw new Error("Resend attachment download failed: " + download.status);
    const bytes = new Uint8Array(await download.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_FILE_BYTES || total + bytes.length > MAX_TOTAL_BYTES) continue;
    const filename = safeName(String(file.filename || "piece-jointe"));
    const path = scope + "/" + ownerId + "/" + conversationId + "/" + file.id + "-" + filename;
    const { error } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: mime, upsert: true });
    if (error) throw new Error("Attachment storage failed: " + error.message);
    total += bytes.length;
    stored.push({ id: file.id, filename: String(file.filename || filename).slice(0, 180), content_type: mime, size: bytes.length, storage_path: path, is_image: mime.startsWith("image/") });
  }
  return stored;
}

export async function storeOutboundEmailAttachments(files: Array<{id:string;filename:string;contentType:string;content:string}>, scope: "platform" | "tenant", ownerId: string, conversationId: string) {
  const stored = await Promise.all(files.map(async (file) => {
    const binary = atob(file.content);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const safeName = file.filename.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 120) || "image";
    const path = scope + "/" + ownerId + "/" + conversationId + "/out-" + file.id + "-" + safeName;
    const { error } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: file.contentType, upsert: true });
    if (error) throw new Error("Impossible d’enregistrer la pièce jointe : " + error.message);
    return { id: file.id, filename: file.filename.slice(0,180), content_type: file.contentType, size: bytes.length, is_image: true, sent_as_email: true, storage_path: path };
  }));
  return stored;
}

export async function signInboundEmailAttachments(value: unknown) {
  if (!Array.isArray(value)) return [];
  return Promise.all(value.filter((item: any) => item && typeof item === "object").map(async (item: any) => {
    // Outbound files are sent through Resend and keep metadata only; inbound files
    // have a private storage_path and receive a short-lived signed download URL.
    if (typeof item.storage_path !== "string") return item;
    const { data } = await db.storage.from(BUCKET).createSignedUrl(item.storage_path, 60 * 60);
    return { ...item, signed_url: data?.signedUrl || null };
  }));
}

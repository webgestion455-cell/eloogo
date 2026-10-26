import { supabase } from "@/integrations/supabase/client";

export const SUPPORT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const SUPPORT_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export type SupportImageAttachment = {
  attachment_path: string;
  attachment_name: string;
  attachment_mime_type: string;
  attachment_size: number;
};

export function validateSupportImage(file: File): string | null {
  if (!SUPPORT_IMAGE_TYPES.includes(file.type as (typeof SUPPORT_IMAGE_TYPES)[number])) return "Choisissez une image JPG, PNG ou WebP.";
  if (file.size < 1 || file.size > SUPPORT_IMAGE_MAX_BYTES) return "L’image doit peser 5 Mo maximum.";
  return null;
}

export async function uploadSupportImage(file: File, tenantId: string, conversationId: string, userId: string): Promise<SupportImageAttachment> {
  const validationError = validateSupportImage(file);
  if (validationError) throw new Error(validationError);
  const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
  const attachmentPath = tenantId + "/" + conversationId + "/" + userId + "/" + crypto.randomUUID() + "." + extension;
  const { error } = await supabase.storage.from("eloogo-support-attachments").upload(attachmentPath, file, { contentType: file.type, cacheControl: "3600", upsert: false });
  if (error) throw error;
  const safeName = file.name.replaceAll("/", "_").replaceAll("\\", "_").trim().slice(0, 180) || ("image." + extension);
  return { attachment_path: attachmentPath, attachment_name: safeName, attachment_mime_type: file.type, attachment_size: file.size };
}

export async function removeUnattachedSupportImage(path: string) {
  const { error } = await supabase.storage.from("eloogo-support-attachments").remove([path]);
  if (error) console.warn("Support attachment cleanup failed", error.message);
}

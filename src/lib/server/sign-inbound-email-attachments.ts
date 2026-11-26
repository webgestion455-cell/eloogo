import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

const BUCKET = "email-attachments";

/** Sign URLs for inbound attachments that were already stored from the original MIME message. */
export async function signInboundEmailAttachments(value: unknown) {
  if (!Array.isArray(value)) return [];
  return Promise.all(value.filter((item: any) => item && typeof item === "object").map(async (item: any) => {
    if (typeof item.storage_path !== "string") return item;
    const { data } = await db.storage.from(BUCKET).createSignedUrl(item.storage_path, 60 * 60);
    return { ...item, signed_url: data?.signedUrl || null };
  }));
}

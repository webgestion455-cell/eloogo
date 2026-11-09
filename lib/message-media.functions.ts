import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const MESSAGE_MEDIA = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/wav": "wav",
  "audio/ogg": "ogg",
  "audio/webm": "webm",
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "text/plain": "txt",
  "text/csv": "csv",
  "application/rtf": "rtf",
  "application/zip": "zip",
  "application/json": "json",
} as const;

const mediaMimeSchema = z.enum([
  "image/jpeg", "image/png", "image/webp", "image/gif", "image/avif",
  "audio/mpeg", "audio/mp4", "audio/aac", "audio/wav", "audio/ogg", "audio/webm",
  "application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain", "text/csv", "application/rtf", "application/zip", "application/json",
]);

async function requireConversationAccess(
  supabase: any,
  tenantId: string,
  conversationId: string,
  userId: string,
) {
  const { data: conversation, error: conversationError } = await supabase.from("tenant_conversations")
    .select("id,type").eq("tenant_id", tenantId).eq("id", conversationId).maybeSingle();
  if (conversationError || !conversation) throw new Error("forbidden");
  if (conversation.type === "customer_chat") {
    const { data: permissions, error } = await supabase.rpc("my_permissions", { _tenant: tenantId });
    if (error || !(Array.isArray(permissions) && (permissions.includes("*") || permissions.includes("messages.manage")))) {
      throw new Error("forbidden");
    }
    return;
  }
  const { data, error } = await supabase.from("tenant_conversation_participants")
    .select("conversation_id").eq("tenant_id", tenantId).eq("conversation_id", conversationId)
    .eq("user_id", userId).is("left_at", null).maybeSingle();
  if (error || !data) throw new Error("forbidden");
}

export const createMessageMediaUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    tenantId: z.string().uuid(),
    conversationId: z.string().uuid(),
    mimeType: mediaMimeSchema,
    fileName: z.string().trim().min(1).max(180),
    size: z.number().int().positive().max(5 * 1024 * 1024),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await requireConversationAccess(context.supabase, data.tenantId, data.conversationId, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: bucket } = await supabaseAdmin.storage.getBucket("media");
    if (!bucket) {
      const { error } = await supabaseAdmin.storage.createBucket("media", {
        public: false,
        fileSizeLimit: 5 * 1024 * 1024,
      });
      if (error && !/already exists/i.test(error.message)) throw new Error("upload_unavailable");
    }
    const ext = MESSAGE_MEDIA[data.mimeType];
    const path = `${data.tenantId}/msg-${data.conversationId}-${crypto.randomUUID()}.${ext}`;
    const { data: signed, error } = await supabaseAdmin.storage.from("media").createSignedUploadUrl(path);
    if (error || !signed) throw new Error("upload_unavailable");
    return { path, token: signed.token, mimeType: data.mimeType, fileName: data.fileName };
  });

export const getMessageMediaUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    tenantId: z.string().uuid(),
    conversationId: z.string().uuid(),
    path: z.string().min(1).max(240),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await requireConversationAccess(context.supabase, data.tenantId, data.conversationId, context.userId);
    const expectedPrefix = `${data.tenantId}/msg-${data.conversationId}-`;
    if (!data.path.startsWith(expectedPrefix)
      || !/^[a-zA-Z0-9_./-]{1,240}$/.test(data.path)
      || data.path.split("/").length !== 2
      || !/\.(jpg|png|webp|gif|avif|mp3|m4a|aac|wav|ogg|webm|pdf|doc|docx|xls|xlsx|ppt|pptx|txt|csv|rtf|zip|json)$/i.test(data.path)) {
      throw new Error("invalid_media_path");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: signed, error } = await supabaseAdmin.storage.from("media").createSignedUrl(data.path, 1800);
    if (error || !signed?.signedUrl) throw new Error("media_unavailable");
    return { url: signed.signedUrl };
  });

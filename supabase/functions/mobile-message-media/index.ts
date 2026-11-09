import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const MIME_EXTENSIONS: Record<string, string> = {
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
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: cors });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function requireConversationAccess(
  userClient: ReturnType<typeof createClient>,
  tenantId: string,
  conversationId: string,
  userId: string,
) {
  const { data: conversation, error } = await userClient
    .from("tenant_conversations")
    .select("id,type,status")
    .eq("tenant_id", tenantId)
    .eq("id", conversationId)
    .maybeSingle();
  if (error || !conversation || conversation.status === "resolved") {
    throw new Error("forbidden");
  }

  if (conversation.type === "customer_chat") {
    const { data: permissions, error: permissionError } = await userClient.rpc(
      "my_permissions",
      { _tenant: tenantId },
    );
    if (
      permissionError ||
      !(
        Array.isArray(permissions) &&
        (permissions.includes("*") || permissions.includes("messages.manage"))
      )
    ) {
      throw new Error("forbidden");
    }
    return;
  }

  const { data: participant, error: participantError } = await userClient
    .from("tenant_conversation_participants")
    .select("conversation_id")
    .eq("tenant_id", tenantId)
    .eq("conversation_id", conversationId)
    .eq("user_id", userId)
    .is("left_at", null)
    .maybeSingle();
  if (participantError || !participant) throw new Error("forbidden");
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  try {
    const authorization = request.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) return json({ error: "unauthorized" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!supabaseUrl || !anonKey || !serviceKey) {
      return json({ error: "backend_not_configured" }, 503);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser();
    const user = authData?.user;
    if (authError || !user) return json({ error: "unauthorized" }, 401);

    const payload = await request.json().catch(() => ({}));
    const tenantId = typeof payload.tenantId === "string" ? payload.tenantId : "";
    const conversationId =
      typeof payload.conversationId === "string" ? payload.conversationId : "";
    if (!uuid.test(tenantId) || !uuid.test(conversationId)) {
      return json({ error: "invalid_reference" }, 400);
    }

    await requireConversationAccess(userClient, tenantId, conversationId, user.id);
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (payload.action === "create-upload") {
      const mimeType = typeof payload.mimeType === "string" ? payload.mimeType : "";
      const fileName = typeof payload.fileName === "string" ? payload.fileName.trim() : "";
      const size = Number(payload.size);
      const extension = MIME_EXTENSIONS[mimeType];
      if (!extension || !fileName || fileName.length > 180 || !Number.isInteger(size) || size < 1 || size > 5 * 1024 * 1024) {
        return json({ error: "invalid_media" }, 400);
      }

      const path = `${tenantId}/msg-${conversationId}-${crypto.randomUUID()}.${extension}`;
      const { data: signed, error } = await admin.storage
        .from("media")
        .createSignedUploadUrl(path);
      if (error || !signed) return json({ error: "upload_unavailable" }, 503);
      return json({ path, token: signed.token, mimeType, fileName });
    }

    if (payload.action === "get-url") {
      const path = typeof payload.path === "string" ? payload.path : "";
      const prefix = `${tenantId}/msg-${conversationId}-`;
      if (
        !path.startsWith(prefix) ||
        !/^[a-zA-Z0-9_./-]{1,240}$/.test(path) ||
        path.split("/").length !== 2 ||
        !/\.(jpg|png|webp|gif|avif|mp3|m4a|aac|wav|ogg|webm|pdf|doc|docx|xls|xlsx|ppt|pptx|txt|csv|rtf|zip|json)$/i.test(path)
      ) {
        return json({ error: "invalid_media_path" }, 400);
      }
      const { data: signed, error } = await admin.storage
        .from("media")
        .createSignedUrl(path, 1800);
      if (error || !signed?.signedUrl) return json({ error: "media_unavailable" }, 404);
      return json({ url: signed.signedUrl });
    }

    return json({ error: "invalid_action" }, 400);
  } catch (error) {
    if (error instanceof Error && error.message === "forbidden") {
      return json({ error: "forbidden" }, 403);
    }
    console.error("Mobile message media error", error);
    return json({ error: "media_request_failed" }, 500);
  }
});

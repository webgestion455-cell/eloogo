import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const slugSchema = z.string().trim().min(3).max(40).regex(/^[a-z0-9](-?[a-z0-9])*$/);
const tokenSchema = z.string().regex(/^[0-9a-f]{64}$/i);

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hashToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function loadPublicChat(slug: string) {
  const { supabaseAdmin: rawAdmin } = await import("@/integrations/supabase/client.server");
  const supabaseAdmin = rawAdmin as any;
  const { data: tenant, error: tenantError } = await supabaseAdmin.from("tenants")
    .select("id,status,name").eq("slug", slug).maybeSingle();
  if (tenantError || !tenant || tenant.status !== "active") return null;
  const { data: settings, error } = await supabaseAdmin.from("tenant_chat_settings")
    .select("widget_enabled,welcome_message,accent_color,require_name,brand_logo_path")
    .eq("tenant_id", tenant.id).maybeSingle();
  if (error || !settings?.widget_enabled) return null;
  return { supabaseAdmin, tenant, settings };
}


const PUBLIC_CHAT_ATTACHMENT_TYPES = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
  "application/pdf": "pdf", "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "text/plain": "txt", "text/csv": "csv",
} as const;

const publicChatAttachmentSchema = z.enum([
  "image/jpeg", "image/png", "image/webp", "application/pdf", "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain", "text/csv",
]);

async function getOrCreatePublicConversation(admin: any, tenantId: string, visitor: any, displayName?: string) {
  let { data: conversation, error } = await admin.from("tenant_conversations")
    .select("id,status").eq("tenant_id", tenantId).eq("type", "customer_chat")
    .eq("visitor_id", visitor.id).neq("status", "resolved")
    .order("last_message_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("chat_conversation_unavailable");
  if (!conversation) {
    const created = await admin.from("tenant_conversations").insert({
      tenant_id: tenantId,
      type: "customer_chat",
      title: displayName ? `Chat — ${displayName.slice(0, 80)}` : "Visiteur du site",
      visitor_id: visitor.id,
      status: "open",
    }).select("id,status").single();
    if (created.error || !created.data) throw new Error("chat_conversation_unavailable");
    conversation = created.data;
  } else if (conversation.status === "pending") {
    const reopened = await admin.from("tenant_conversations").update({ status: "open", updated_at: new Date().toISOString() })
      .eq("id", conversation.id).eq("tenant_id", tenantId);
    if (reopened.error) throw new Error("chat_conversation_unavailable");
  }
  return conversation as { id: string; status: string };
}

function parsePublicMediaBody(body: string) {
  const match = body.match(/^ELGOMEDIA1:([^\n]+)(?:\n\n([\s\S]*))?$/);
  if (!match) return null;
  try {
    const value = JSON.parse(decodeURIComponent(match[1])) as { path?: unknown; mimeType?: unknown; fileName?: unknown };
    if (typeof value.path !== "string" || typeof value.mimeType !== "string" || typeof value.fileName !== "string") return null;
    return { path: value.path, mimeType: value.mimeType, fileName: value.fileName, text: match[2] ?? "" };
  } catch {
    return null;
  }
}

async function findVisitor(admin: any, tenantId: string, token: string) {
  const tokenHash = await hashToken(token);
  const { data, error } = await admin.from("tenant_chat_visitors")
    .select("id,tenant_id,display_name,contact_email,expires_at,revoked_at")
    .eq("tenant_id", tenantId).eq("token_hash", tokenHash).maybeSingle();
  if (error || !data || data.revoked_at || new Date(data.expires_at).getTime() <= Date.now()) return null;
  return data;
}

export const getPublicChatConfig = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ slug: slugSchema }).parse(input))
  .handler(async ({ data }) => {
    const chat = await loadPublicChat(data.slug);
    if (!chat) return { enabled: false, businessName: "", logoUrl: null, welcomeMessage: "", accentColor: "#2563eb", requireName: false };
    let logoUrl: string | null = null;
    const logoPath = chat.settings.brand_logo_path;
    if (typeof logoPath === "string" && logoPath.startsWith(`${chat.tenant.id}/chat-brand-`)
      && /^[a-zA-Z0-9_./-]{1,240}$/.test(logoPath) && logoPath.split("/").length === 2
      && /\.(jpg|png|webp)$/i.test(logoPath)) {
      const { data: signedLogo } = await chat.supabaseAdmin.storage.from("media").createSignedUrl(logoPath, 1800);
      logoUrl = signedLogo?.signedUrl ?? null;
    }
    return {
      enabled: true,
      businessName: chat.tenant.name,
      logoUrl,
      welcomeMessage: chat.settings.welcome_message,
      accentColor: chat.settings.accent_color,
      requireName: chat.settings.require_name,
    };
  });

export const startPublicChat = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    slug: slugSchema,
    token: tokenSchema.optional(),
    name: z.string().trim().min(2).max(100).optional(),
    email: z.string().trim().email().max(254).optional(),
  }).parse(input))
  .handler(async ({ data }) => {
    const chat = await loadPublicChat(data.slug);
    if (!chat) throw new Error("chat_unavailable");

    let token = data.token;
    let visitor = token ? await findVisitor(chat.supabaseAdmin, chat.tenant.id, token) : null;
    if (!visitor) {
      token = randomToken();
      const { data: created, error } = await chat.supabaseAdmin.from("tenant_chat_visitors").insert({
        tenant_id: chat.tenant.id,
        token_hash: await hashToken(token),
        display_name: data.name ?? null,
        contact_email: data.email ?? null,
      }).select("id,tenant_id,display_name,contact_email,expires_at,revoked_at").single();
      if (error || !created) throw new Error("chat_session_unavailable");
      visitor = created;
    } else {
      const patch: Record<string, unknown> = { last_seen_at: new Date().toISOString() };
      if (data.name) patch.display_name = data.name;
      if (data.email) patch.contact_email = data.email;
      const { error } = await chat.supabaseAdmin.from("tenant_chat_visitors").update(patch)
        .eq("id", visitor.id).eq("tenant_id", chat.tenant.id);
      if (error) throw new Error("chat_session_unavailable");
    }
    return {
      token,
      welcomeMessage: chat.settings.welcome_message,
      accentColor: chat.settings.accent_color,
      requireName: chat.settings.require_name,
      displayName: visitor.display_name ?? data.name ?? "",
    };
  });

export const getPublicChatMessages = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    slug: slugSchema,
    token: tokenSchema,
  }).parse(input))
  .handler(async ({ data }) => {
    const chat = await loadPublicChat(data.slug);
    if (!chat) return { messages: [] };
    const visitor = await findVisitor(chat.supabaseAdmin, chat.tenant.id, data.token);
    if (!visitor) throw new Error("chat_session_expired");
    const { data: conversation, error: conversationError } = await chat.supabaseAdmin.from("tenant_conversations")
      .select("id").eq("tenant_id", chat.tenant.id).eq("type", "customer_chat")
      .eq("visitor_id", visitor.id).neq("status", "resolved")
      .order("last_message_at", { ascending: false }).limit(1).maybeSingle();
    if (conversationError) throw new Error("chat_messages_unavailable");
    if (!conversation) return { messages: [] };
    const { data: messages, error } = await chat.supabaseAdmin.from("tenant_messages")
      .select("id,sender_type,sender_id,body,created_at,edited_at,deleted_at")
      .eq("tenant_id", chat.tenant.id).eq("conversation_id", conversation.id)
      .order("created_at", { ascending: false }).limit(100);
    if (error) throw new Error("chat_messages_unavailable");
    const memberIds = [...new Set((messages ?? [])
      .filter((message: any) => message.sender_type === "member" && typeof message.sender_id === "string")
      .map((message: any) => message.sender_id as string))];
    const memberNames = new Map<string, string>();
    if (memberIds.length) {
      const { data: members, error: membersError } = await chat.supabaseAdmin.from("tenant_members")
        .select("user_id,display_name").eq("tenant_id", chat.tenant.id).in("user_id", memberIds);
      if (!membersError) {
        for (const member of members ?? []) {
          if (typeof member.display_name === "string" && member.display_name.trim()) {
            memberNames.set(member.user_id, member.display_name.trim());
          }
        }
      }
    }
    const hydrated = await Promise.all((messages ?? []).reverse().map(async (message: any) => {
      const senderName = message.sender_type === "member" && typeof message.sender_id === "string"
        ? memberNames.get(message.sender_id) ?? null
        : null;
      const attachment = parsePublicMediaBody(message.body);
      if (!attachment || !attachment.path.startsWith(`${chat.tenant.id}/msg-${conversation.id}-`)
        || !/^[a-zA-Z0-9_./-]{1,240}$/.test(attachment.path)
        || attachment.path.split("/").length !== 2
        || !(attachment.mimeType in PUBLIC_CHAT_ATTACHMENT_TYPES)
        || !attachment.path.endsWith(`.${PUBLIC_CHAT_ATTACHMENT_TYPES[attachment.mimeType as keyof typeof PUBLIC_CHAT_ATTACHMENT_TYPES]}`)) {
        return { ...message, senderName, displayBody: message.body, attachmentUrl: null, attachmentName: null, attachmentMimeType: null };
      }
      const { data: signed } = await chat.supabaseAdmin.storage.from("media").createSignedUrl(attachment.path, 1800);
      return {
        ...message,
        senderName,
        displayBody: attachment.text,
        attachmentUrl: signed?.signedUrl ?? null,
        attachmentName: attachment.fileName,
        attachmentMimeType: attachment.mimeType,
      };
    }));
    return { messages: hydrated };
  });

export const sendPublicChatMessage = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    slug: slugSchema,
    token: tokenSchema,
    body: z.string().trim().min(1).max(2000),
    name: z.string().trim().min(2).max(100).optional(),
    email: z.string().trim().email().max(254).optional(),
  }).parse(input))
  .handler(async ({ data }) => {
    const chat = await loadPublicChat(data.slug);
    if (!chat) throw new Error("chat_unavailable");
    const visitor = await findVisitor(chat.supabaseAdmin, chat.tenant.id, data.token);
    if (!visitor) throw new Error("chat_session_expired");
    if (chat.settings.require_name && !(data.name ?? visitor.display_name)?.trim()) throw new Error("chat_name_required");

    if (data.name || data.email) {
      const patch: Record<string, unknown> = { last_seen_at: new Date().toISOString() };
      if (data.name) patch.display_name = data.name;
      if (data.email) patch.contact_email = data.email;
      const { error } = await chat.supabaseAdmin.from("tenant_chat_visitors").update(patch)
        .eq("id", visitor.id).eq("tenant_id", chat.tenant.id);
      if (error) throw new Error("chat_session_unavailable");
    }

    const { data: allowed, error: limitError } = await chat.supabaseAdmin.rpc("consume_tenant_chat_rate_limit", {
      p_visitor_id: visitor.id, p_tenant_id: chat.tenant.id, p_limit: 8,
    });
    if (limitError || allowed !== true) throw new Error("chat_rate_limited");

    let { data: conversation, error: conversationError } = await chat.supabaseAdmin.from("tenant_conversations")
      .select("id,status").eq("tenant_id", chat.tenant.id).eq("type", "customer_chat")
      .eq("visitor_id", visitor.id).neq("status", "resolved")
      .order("last_message_at", { ascending: false }).limit(1).maybeSingle();
    if (conversationError) throw new Error("chat_conversation_unavailable");
    if (!conversation) {
      const created = await chat.supabaseAdmin.from("tenant_conversations").insert({
        tenant_id: chat.tenant.id,
        type: "customer_chat",
        title: (data.name ?? visitor.display_name) ? `Chat — ${(data.name ?? visitor.display_name).slice(0, 80)}` : "Visiteur du site",
        visitor_id: visitor.id,
        status: "open",
      }).select("id,status").single();
      if (created.error || !created.data) throw new Error("chat_conversation_unavailable");
      conversation = created.data;
    } else if (conversation.status === "pending") {
      const reopened = await chat.supabaseAdmin.from("tenant_conversations").update({ status: "open", updated_at: new Date().toISOString() })
        .eq("id", conversation.id).eq("tenant_id", chat.tenant.id);
      if (reopened.error) throw new Error("chat_conversation_unavailable");
    }

    const { error: messageError } = await chat.supabaseAdmin.from("tenant_messages").insert({
      conversation_id: conversation.id,
      tenant_id: chat.tenant.id,
      sender_type: "visitor",
      sender_id: null,
      visitor_id: visitor.id,
      body: data.body,
    });
    if (messageError) throw new Error("chat_send_failed");
    return { ok: true };
  });


export const createPublicChatMediaUpload = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    slug: slugSchema,
    token: tokenSchema,
    mimeType: publicChatAttachmentSchema,
    fileName: z.string().trim().min(1).max(180),
    size: z.number().int().positive().max(5 * 1024 * 1024),
    name: z.string().trim().min(2).max(100).optional(),
  }).parse(input))
  .handler(async ({ data }) => {
    const chat = await loadPublicChat(data.slug);
    if (!chat) throw new Error("chat_unavailable");
    const visitor = await findVisitor(chat.supabaseAdmin, chat.tenant.id, data.token);
    if (!visitor) throw new Error("chat_session_expired");
    if (chat.settings.require_name && !(data.name ?? visitor.display_name)?.trim()) throw new Error("chat_name_required");
    const { data: allowed, error: limitError } = await chat.supabaseAdmin.rpc("consume_tenant_chat_rate_limit", {
      p_visitor_id: visitor.id, p_tenant_id: chat.tenant.id, p_limit: 8,
    });
    if (limitError || allowed !== true) throw new Error("chat_rate_limited");

    const conversation = await getOrCreatePublicConversation(chat.supabaseAdmin, chat.tenant.id, visitor, data.name ?? visitor.display_name ?? undefined);
    const ext = PUBLIC_CHAT_ATTACHMENT_TYPES[data.mimeType];
    const path = `${chat.tenant.id}/msg-${conversation.id}-${crypto.randomUUID()}.${ext}`;
    const { data: signed, error } = await chat.supabaseAdmin.storage.from("media").createSignedUploadUrl(path, { upsert: false });
    if (error || !signed?.token) throw new Error("chat_attachment_upload_unavailable");
    return { path, token: signed.token, conversationId: conversation.id };
  });

export const sendPublicChatAttachment = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    slug: slugSchema,
    token: tokenSchema,
    conversationId: z.string().uuid(),
    path: z.string().min(1).max(240),
    mimeType: publicChatAttachmentSchema,
    fileName: z.string().trim().min(1).max(180),
    size: z.number().int().positive().max(5 * 1024 * 1024),
    body: z.string().trim().max(2000).optional(),
    name: z.string().trim().min(2).max(100).optional(),
    email: z.string().trim().email().max(254).optional(),
  }).parse(input))
  .handler(async ({ data }) => {
    const chat = await loadPublicChat(data.slug);
    if (!chat) throw new Error("chat_unavailable");
    const visitor = await findVisitor(chat.supabaseAdmin, chat.tenant.id, data.token);
    if (!visitor) throw new Error("chat_session_expired");
    if (chat.settings.require_name && !(data.name ?? visitor.display_name)?.trim()) throw new Error("chat_name_required");

    const expectedPrefix = `${chat.tenant.id}/msg-${data.conversationId}-`;
    if (!data.path.startsWith(expectedPrefix) || data.path.split("/").length !== 2
      || !/^[a-zA-Z0-9_./-]{1,240}$/.test(data.path)
      || !data.path.endsWith(`.${PUBLIC_CHAT_ATTACHMENT_TYPES[data.mimeType]}`)) {
      throw new Error("invalid_media_path");
    }
    const { data: conversation, error: conversationError } = await chat.supabaseAdmin.from("tenant_conversations")
      .select("id,status,visitor_id").eq("id", data.conversationId).eq("tenant_id", chat.tenant.id)
      .eq("type", "customer_chat").eq("visitor_id", visitor.id).maybeSingle();
    if (conversationError || !conversation || conversation.status === "resolved") throw new Error("forbidden");

    // A short-lived signed URL is only issued if the uploaded object actually exists.
    const { error: mediaError } = await chat.supabaseAdmin.storage.from("media").createSignedUrl(data.path, 60);
    if (mediaError) throw new Error("chat_attachment_missing");

    if (data.name || data.email) {
      const patch: Record<string, unknown> = { last_seen_at: new Date().toISOString() };
      if (data.name) patch.display_name = data.name;
      if (data.email) patch.contact_email = data.email;
      const { error } = await chat.supabaseAdmin.from("tenant_chat_visitors").update(patch)
        .eq("id", visitor.id).eq("tenant_id", chat.tenant.id);
      if (error) throw new Error("chat_session_unavailable");
    }

    const attachment = encodeURIComponent(JSON.stringify({
      path: data.path, mimeType: data.mimeType, fileName: data.fileName,
    }));
    const messageBody = `ELGOMEDIA1:${attachment}${data.body ? `\n\n${data.body}` : ""}`;
    const { data: existingMessage, error: duplicateError } = await chat.supabaseAdmin.from("tenant_messages")
      .select("id").eq("tenant_id", chat.tenant.id).eq("conversation_id", conversation.id)
      .eq("visitor_id", visitor.id).eq("body", messageBody).limit(1).maybeSingle();
    if (!duplicateError && existingMessage) return { ok: true };
    if (duplicateError) throw new Error("chat_send_failed");
    const { error: messageError } = await chat.supabaseAdmin.from("tenant_messages").insert({
      conversation_id: conversation.id,
      tenant_id: chat.tenant.id,
      sender_type: "visitor",
      sender_id: null,
      visitor_id: visitor.id,
      body: messageBody,
    });
    if (messageError) {
      await chat.supabaseAdmin.storage.from("media").remove([data.path]);
      throw new Error("chat_send_failed");
    }
    return { ok: true };
  });


const CHAT_BRAND_LOGO_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

export const createChatBrandLogoUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    tenantId: z.string().uuid(),
    mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
    size: z.number().int().positive().max(2 * 1024 * 1024),
  }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: permissions, error: permissionError } = await context.supabase.rpc("my_permissions", { _tenant: data.tenantId });
    if (permissionError || !Array.isArray(permissions)
      || !(permissions.includes("*") || permissions.includes("settings.manage"))) {
      throw new Error("forbidden");
    }
    const { data: tenant, error: tenantError } = await context.supabase.from("tenants")
      .select("id,status").eq("id", data.tenantId).maybeSingle();
    if (tenantError || !tenant || tenant.status !== "active") throw new Error("forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const ext = CHAT_BRAND_LOGO_TYPES[data.mimeType];
    const path = `${data.tenantId}/chat-brand-${crypto.randomUUID()}.${ext}`;
    const { data: signed, error } = await supabaseAdmin.storage.from("media").createSignedUploadUrl(path);
    if (error || !signed?.token) throw new Error("chat_logo_upload_unavailable");
    return { path, token: signed.token };
  });


const PublicChatPushSubscriptionSchema = z.object({
  endpoint: z.string().url().refine((value) => value.startsWith("https://"), "invalid_push_endpoint"),
  keys: z.object({
    p256dh: z.string().min(1).max(512),
    auth: z.string().min(1).max(256),
  }),
});

export const savePublicChatPushSubscription = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    slug: slugSchema,
    token: tokenSchema,
    subscription: PublicChatPushSubscriptionSchema,
  }).parse(input))
  .handler(async ({ data }) => {
    const chat = await loadPublicChat(data.slug);
    if (!chat) throw new Error("chat_unavailable");
    const visitor = await findVisitor(chat.supabaseAdmin, chat.tenant.id, data.token);
    if (!visitor) throw new Error("chat_session_expired");
    const { error } = await chat.supabaseAdmin.from("public_chat_push_subscriptions").upsert({
      tenant_id: chat.tenant.id,
      visitor_id: visitor.id,
      endpoint: data.subscription.endpoint,
      subscription: data.subscription,
    }, { onConflict: "visitor_id,endpoint" });
    if (error) throw new Error("chat_push_subscription_failed");
    return { ok: true };
  });


export const getPublicChatPushStatus = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    slug: slugSchema,
    token: tokenSchema,
  }).parse(input))
  .handler(async ({ data }) => {
    const chat = await loadPublicChat(data.slug);
    if (!chat) return { enabled: false };
    const visitor = await findVisitor(chat.supabaseAdmin, chat.tenant.id, data.token);
    if (!visitor) return { enabled: false };
    const { data: subscriptions, error } = await chat.supabaseAdmin.from("public_chat_push_subscriptions")
      .select("id").eq("tenant_id", chat.tenant.id).eq("visitor_id", visitor.id).limit(1);
    return { enabled: !error && Boolean(subscriptions?.length) };
  });


export const disablePublicChatPush = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ slug: slugSchema, token: tokenSchema }).parse(input))
  .handler(async ({ data }) => {
    const chat = await loadPublicChat(data.slug);
    if (!chat) return { ok: true };
    const visitor = await findVisitor(chat.supabaseAdmin, chat.tenant.id, data.token);
    if (!visitor) return { ok: true };
    const { error } = await chat.supabaseAdmin.from("public_chat_push_subscriptions")
      .delete().eq("tenant_id", chat.tenant.id).eq("visitor_id", visitor.id);
    if (error) throw new Error("chat_push_unsubscribe_failed");
    return { ok: true };
  });

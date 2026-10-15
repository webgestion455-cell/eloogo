import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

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
    .select("id,status").eq("slug", slug).maybeSingle();
  if (tenantError || !tenant || tenant.status !== "active") return null;
  const { data: settings, error } = await supabaseAdmin.from("tenant_chat_settings")
    .select("widget_enabled,welcome_message,accent_color,require_name")
    .eq("tenant_id", tenant.id).maybeSingle();
  if (error || !settings?.widget_enabled) return null;
  return { supabaseAdmin, tenant, settings };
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
    if (!chat) return { enabled: false, welcomeMessage: "", accentColor: "#2563eb", requireName: false };
    return {
      enabled: true,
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
      .select("id,sender_type,body,created_at,edited_at,deleted_at")
      .eq("tenant_id", chat.tenant.id).eq("conversation_id", conversation.id)
      .order("created_at", { ascending: false }).limit(100);
    if (error) throw new Error("chat_messages_unavailable");
    return { messages: (messages ?? []).reverse() };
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

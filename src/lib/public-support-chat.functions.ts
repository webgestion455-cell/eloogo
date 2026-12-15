import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const tokenSchema = z.string().regex(/^[0-9a-f]{64}$/i);
const nameSchema = z.string().trim().min(2).max(100);
const emailSchema = z.string().trim().email().max(254).optional();
function randomToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function hashToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function adminClient() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}
async function findConversation(admin: any, token: string) {
  const { data, error } = await admin.from("eloogo_public_support_conversations")
    .select("id,status,visitor_name,visitor_email,subject,last_message_at,assigned_to,assigned_department,handoff_requested_at")
    .eq("visitor_token_hash", await hashToken(token)).maybeSingle();
  if (error) throw new Error("public_support_unavailable");
  return data;
}
export const startPublicSupportChat = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token: tokenSchema.optional(), name: nameSchema, email: emailSchema }).parse(input))
  .handler(async ({ data }) => {
    const admin = await adminClient();
    if (data.token) {
      const existing = await findConversation(admin, data.token);
      if (existing && existing.status !== "resolved") {
        const patch: Record<string, unknown> = {};
        if (data.name !== existing.visitor_name) patch.visitor_name = data.name;
        if (data.email && data.email !== existing.visitor_email) patch.visitor_email = data.email;
        if (Object.keys(patch).length) await admin.from("eloogo_public_support_conversations").update(patch).eq("id", existing.id);
        return { token: data.token, conversationId: existing.id, displayName: data.name, status: existing.status };
      }
    }
    const token = randomToken();
    const { data: conversation, error } = await admin.from("eloogo_public_support_conversations").insert({
      visitor_token_hash: await hashToken(token), visitor_name: data.name, visitor_email: data.email ?? null,
      subject: "Assistance demandée depuis l’assistant ElooGo", status: "open", handoff_requested_at: new Date().toISOString(),
    }).select("id,status").single();
    if (error || !conversation) throw new Error("public_support_unavailable");
    const { error: firstMessageError } = await admin.from("eloogo_public_support_messages").insert({
      conversation_id: conversation.id, sender_type: "eloogo", sender_id: null,
      body: "Bonjour ! Merci d’avoir contacté ElooGo. Votre message sera traité par notre équipe de support.",
    });
    if (firstMessageError) throw new Error("public_support_unavailable");
    return { token, conversationId: conversation.id, displayName: data.name, status: conversation.status };
  });
export const closePublicSupportChat = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token: tokenSchema }).parse(input))
  .handler(async ({ data }) => {
    const admin = await adminClient();
    const conversation = await findConversation(admin, data.token);
    if (!conversation) throw new Error("public_support_session_expired");
    if (conversation.status === "resolved") return { ok: true, alreadyClosed: true };
    const { error } = await admin.from("eloogo_public_support_conversations").update({
      status: "resolved", closed_at: new Date().toISOString(), closed_by: "visitor", updated_at: new Date().toISOString(),
    }).eq("id", conversation.id).neq("status", "resolved");
    if (error) throw new Error("public_support_close_failed");
    return { ok: true, alreadyClosed: false };
  });

export const getPublicSupportMessages = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token: tokenSchema }).parse(input))
  .handler(async ({ data }) => {
    const admin = await adminClient();
    const conversation = await findConversation(admin, data.token);
    if (!conversation) throw new Error("public_support_session_expired");
    const { data: messages, error } = await admin.from("eloogo_public_support_messages")
      .select("id,sender_type,sender_id,body,created_at").eq("conversation_id", conversation.id)
      .order("created_at", { ascending: true }).limit(200);
    if (error) throw new Error("public_support_unavailable");
    const supportSenderIds = [...new Set((messages ?? [])
      .filter((message: any) => message.sender_type === "eloogo" && message.sender_id)
      .map((message: any) => message.sender_id as string))];
    const profiles = new Map<string, { display_name: string; avatar_url: string | null }>();
    await Promise.all(supportSenderIds.map(async (senderId) => {
      try {
        const { data: result, error: profileError } = await admin.auth.admin.getUserById(senderId);
        if (profileError || !result?.user) return;
        const metadata = result.user.user_metadata ?? {};
        const displayName = [metadata.full_name, metadata.name, result.user.email?.split("@")[0]]
          .find((value) => typeof value === "string" && value.trim())?.trim() || "Équipe support ElooGo";
        const candidateAvatar = metadata.avatar_url || metadata.picture;
        const avatarUrl = typeof candidateAvatar === "string" && /^https:\/\//i.test(candidateAvatar) ? candidateAvatar : null;
        profiles.set(senderId, { display_name: displayName, avatar_url: avatarUrl });
      } catch {
        // The message remains readable with the neutral ElooGo support fallback identity.
      }
    }));
    return {
      conversation,
      messages: (messages ?? []).map((message: any) => {
        const profile = message.sender_type === "eloogo" && message.sender_id ? profiles.get(message.sender_id) : undefined;
        return {
          ...message,
          sender_name: profile?.display_name ?? (message.sender_type === "eloogo" ? "Équipe support ElooGo" : null),
          sender_avatar_url: profile?.avatar_url ?? null,
        };
      }),
    };
  });
export const sendPublicSupportMessage = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token: tokenSchema, body: z.string().trim().min(1).max(4000) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await adminClient();
    const conversation = await findConversation(admin, data.token);
    if (!conversation) throw new Error("public_support_session_expired");
    if (conversation.status === "resolved") throw new Error("public_support_resolved");
    const { count, error: countError } = await admin.from("eloogo_public_support_messages")
      .select("id", { count: "exact", head: true }).eq("conversation_id", conversation.id)
      .eq("sender_type", "visitor").gte("created_at", new Date(Date.now() - 60_000).toISOString());
    if (countError) throw new Error("public_support_unavailable");
    if ((count ?? 0) >= 8) throw new Error("public_support_rate_limited");
    const now = new Date().toISOString();
    const { error } = await admin.from("eloogo_public_support_messages").insert({
      conversation_id: conversation.id, sender_type: "visitor", sender_id: null, body: data.body,
    });
    if (error) throw new Error("public_support_send_failed");
    const { error: updateError } = await admin.from("eloogo_public_support_conversations").update({
      status: "open", last_message_at: now, last_message_preview: data.body.slice(0, 180), updated_at: now,
    }).eq("id", conversation.id);
    if (updateError) throw new Error("public_support_send_failed");
    return { ok: true };
  });

const publicPushSubscriptionSchema = z.object({
  endpoint: z.string().url().refine((value) => value.startsWith("https://"), "invalid_push_endpoint"),
  keys: z.object({ p256dh: z.string().min(20).max(300), auth: z.string().min(10).max(200) }),
});
export const getPublicSupportPushStatus = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token: tokenSchema }).parse(input))
  .handler(async ({ data }) => {
    const admin = await adminClient();
    const conversation = await findConversation(admin, data.token);
    if (!conversation) throw new Error("public_support_session_expired");
    const { data: rows, error } = await admin.from("eloogo_public_support_push_subscriptions")
      .select("id").eq("conversation_id", conversation.id).limit(1);
    if (error) throw new Error("public_support_push_status_unavailable");
    return { enabled: Boolean(rows?.length) };
  });
export const savePublicSupportPushSubscription = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token: tokenSchema, subscription: publicPushSubscriptionSchema }).parse(input))
  .handler(async ({ data }) => {
    const admin = await adminClient();
    const conversation = await findConversation(admin, data.token);
    if (!conversation) throw new Error("public_support_session_expired");
    const { error } = await admin.from("eloogo_public_support_push_subscriptions").upsert({
      conversation_id: conversation.id,
      endpoint: data.subscription.endpoint,
      subscription: data.subscription,
      last_used_at: new Date().toISOString(),
    }, { onConflict: "conversation_id,endpoint" });
    if (error) throw new Error("public_support_push_save_failed");
    return { enabled: true };
  });
export const disablePublicSupportPush = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token: tokenSchema }).parse(input))
  .handler(async ({ data }) => {
    const admin = await adminClient();
    const conversation = await findConversation(admin, data.token);
    if (!conversation) throw new Error("public_support_session_expired");
    const { error } = await admin.from("eloogo_public_support_push_subscriptions")
      .delete().eq("conversation_id", conversation.id);
    if (error) throw new Error("public_support_push_disable_failed");
    return { enabled: false };
  });

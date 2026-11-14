import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const hash = async (value: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
function cors(origin: string | null, allowed: string[] = []) {
  const headers = new Headers({ "Vary": "Origin", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Max-Age": "600" });
  if (origin && allowed.includes(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
}
function json(data: unknown, status = 200, headers = new Headers()) {
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers });
}
async function findKey(request: Request) {
  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer (elg_pub_[a-f0-9]{64})$/i);
  if (!match) return null;
  const key = match[1];
  const { data, error } = await db.from("tenant_public_api_keys")
    .select("id,tenant_id,key_hash,scopes,allowed_origins,revoked_at")
    .eq("key_prefix", key.slice(0, 16)).maybeSingle();
  if (error || !data || data.revoked_at || await hash(key) !== data.key_hash) return null;
  const { data: tenant, error: tenantError } = await db.from("tenants").select("id,slug,name,status").eq("id", data.tenant_id).maybeSingle();
  if (tenantError || !tenant || tenant.status !== "active") return null;
  const origin = request.headers.get("Origin");
  const allowed = (data.allowed_origins || []) as string[];
  if (origin && !allowed.includes(origin)) return { forbiddenOrigin: true, allowed };
  await db.from("tenant_public_api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", data.id);
  return { keyId: data.id, tenantId: data.tenant_id, tenant, scopes: data.scopes as string[], allowed };
}
async function chatSettings(tenantId: string) {
  const { data, error } = await db.from("tenant_chat_settings")
    .select("widget_enabled,welcome_message,accent_color,require_name,brand_logo_path")
    .eq("tenant_id", tenantId).maybeSingle();
  if (error || !data?.widget_enabled) return null;
  return data;
}
async function visitorFor(tenantId: string, token: string) {
  const { data, error } = await db.from("tenant_chat_visitors")
    .select("id,tenant_id,display_name,contact_email,expires_at,revoked_at")
    .eq("tenant_id", tenantId).eq("token_hash", await hash(token)).maybeSingle();
  if (error || !data || data.revoked_at || new Date(data.expires_at).getTime() <= Date.now()) return null;
  return data;
}
async function handler(request: Request) {
  if (request.method === "OPTIONS") { const origin = request.headers.get("Origin"); const headers = cors(origin, origin ? [origin] : []); return new Response(null, { status: 204, headers }); }
  const auth = await findKey(request);
  if (!auth) return json({ error: "invalid_api_key", message: "Clé API absente, invalide, révoquée ou entreprise inactive." }, 401);
  const headers = cors(request.headers.get("Origin"), auth.allowed);
  if ("forbiddenOrigin" in auth) return json({ error: "origin_not_allowed" }, 403, headers);
  const url = new URL(request.url);
  if (request.method === "GET") {
    if (!auth.scopes.includes("chat:read")) return json({ error: "insufficient_scope" }, 403, headers);
    const settings = await chatSettings(auth.tenantId);
    if (!settings) return json({ error: "chat_disabled", message: "Le chat public est désactivé." }, 404, headers);
    let logoUrl: string | null = null;
    const path = settings.brand_logo_path;
    if (typeof path === "string" && path.startsWith(auth.tenantId + "/chat-brand-") && path.split("/").length === 2 && /\.(jpg|png|webp)$/i.test(path)) {
      const { data } = await db.storage.from("media").createSignedUrl(path, 1800);
      logoUrl = data?.signedUrl ?? null;
    }
    return json({ data: { business: { name: auth.tenant.name, slug: auth.tenant.slug }, chat: { enabled: true, welcomeMessage: settings.welcome_message, accentColor: settings.accent_color, requireName: settings.require_name, logoUrl } } }, 200, headers);
  }
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, headers);
  let body: any;
  try { body = await request.json(); } catch { return json({ error: "invalid_json" }, 400, headers); }
  const action = body?.action;
  if (action === "session") {
    if (!auth.scopes.includes("chat:write")) return json({ error: "insufficient_scope" }, 403, headers);
    const parsed = z.object({ action: z.literal("session"), token: z.string().regex(/^[a-f0-9]{64}$/i).optional(), name: z.string().trim().min(2).max(100).optional(), email: z.string().trim().email().max(254).optional() }).safeParse(body);
    if (!parsed.success) return json({ error: "invalid_request", details: parsed.error.flatten() }, 400, headers);
    const settings = await chatSettings(auth.tenantId);
    if (!settings) return json({ error: "chat_disabled" }, 404, headers);
    let token = parsed.data.token;
    let visitor = token ? await visitorFor(auth.tenantId, token) : null;
    if (!visitor) {
      const clientIp = request.headers.get("CF-Connecting-IP") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
      const ipDigest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(clientIp));
      const ipHash = Array.from(new Uint8Array(ipDigest), (byte) => byte.toString(16).padStart(2, "0")).join("");
      const { data: sessionAllowed, error: sessionLimitError } = await db.rpc("consume_tenant_chat_session_rate_limit", { p_tenant_id: auth.tenantId, p_ip_hash: ipHash, p_limit: 20 });
      if (sessionLimitError || sessionAllowed !== true) return json({ error: "session_rate_limited" }, 429, headers);
      token = hex(crypto.getRandomValues(new Uint8Array(32)));
      const { data, error } = await db.from("tenant_chat_visitors").insert({ tenant_id: auth.tenantId, token_hash: await hash(token), display_name: parsed.data.name ?? null, contact_email: parsed.data.email ?? null }).select("id,tenant_id,display_name,contact_email,expires_at,revoked_at").single();
      if (error || !data) return json({ error: "session_unavailable" }, 500, headers);
      visitor = data;
    } else {
      const patch: Record<string, unknown> = { last_seen_at: new Date().toISOString() };
      if (parsed.data.name) patch.display_name = parsed.data.name;
      if (parsed.data.email) patch.contact_email = parsed.data.email;
      await db.from("tenant_chat_visitors").update(patch).eq("id", visitor.id).eq("tenant_id", auth.tenantId);
    }
    if (settings.require_name && !(parsed.data.name ?? visitor.display_name)?.trim()) return json({ error: "name_required" }, 422, headers);
    return json({ data: { token, displayName: visitor.display_name ?? parsed.data.name ?? "", welcomeMessage: settings.welcome_message, accentColor: settings.accent_color, requireName: settings.require_name } }, 200, headers);
  }
  if (action === "messages") {
    if (!auth.scopes.includes("chat:read")) return json({ error: "insufficient_scope" }, 403, headers);
    const parsed = z.object({ action: z.literal("messages"), token: z.string().regex(/^[a-f0-9]{64}$/i) }).safeParse(body);
    if (!parsed.success) return json({ error: "invalid_request" }, 400, headers);
    const visitor = await visitorFor(auth.tenantId, parsed.data.token);
    if (!visitor) return json({ error: "invalid_session" }, 401, headers);
    const { data: conversation, error: ce } = await db.from("tenant_conversations").select("id").eq("tenant_id", auth.tenantId).eq("type", "customer_chat").eq("visitor_id", visitor.id).neq("status", "resolved").order("last_message_at", { ascending: false }).limit(1).maybeSingle();
    if (ce) return json({ error: "messages_unavailable" }, 500, headers);
    if (!conversation) return json({ data: { messages: [] } }, 200, headers);
    const { data, error } = await db.from("tenant_messages").select("id,sender_type,body,created_at,edited_at,deleted_at").eq("tenant_id", auth.tenantId).eq("conversation_id", conversation.id).order("created_at", { ascending: true }).limit(100);
    if (error) return json({ error: "messages_unavailable" }, 500, headers);
    return json({ data: { messages: data ?? [] } }, 200, headers);
  }
  if (action === "send") {
    if (!auth.scopes.includes("chat:write")) return json({ error: "insufficient_scope" }, 403, headers);
    const parsed = z.object({ action: z.literal("send"), token: z.string().regex(/^[a-f0-9]{64}$/i), message: z.string().trim().min(1).max(4000), name: z.string().trim().min(2).max(100).optional(), email: z.string().trim().email().max(254).optional() }).safeParse(body);
    if (!parsed.success) return json({ error: "invalid_request", details: parsed.error.flatten() }, 400, headers);
    const settings = await chatSettings(auth.tenantId);
    if (!settings) return json({ error: "chat_disabled" }, 404, headers);
    const visitor = await visitorFor(auth.tenantId, parsed.data.token);
    if (!visitor) return json({ error: "invalid_session" }, 401, headers);
    if (settings.require_name && !(parsed.data.name ?? visitor.display_name)?.trim()) return json({ error: "name_required" }, 422, headers);
    const { data: allowed, error: rateError } = await db.rpc("consume_tenant_chat_rate_limit", { p_visitor_id: visitor.id, p_tenant_id: auth.tenantId, p_limit: 8 });
    if (rateError || allowed !== true) return json({ error: "rate_limited" }, 429, headers);
    let { data: conversation, error: convError } = await db.from("tenant_conversations").select("id,status").eq("tenant_id", auth.tenantId).eq("type", "customer_chat").eq("visitor_id", visitor.id).neq("status", "resolved").order("last_message_at", { ascending: false }).limit(1).maybeSingle();
    if (convError) return json({ error: "conversation_unavailable" }, 500, headers);
    if (!conversation) {
      const created = await db.from("tenant_conversations").insert({ tenant_id: auth.tenantId, type: "customer_chat", title: parsed.data.name ? "Chat — " + parsed.data.name.slice(0,80) : "Visiteur du site", visitor_id: visitor.id, status: "open" }).select("id,status").single();
      if (created.error || !created.data) return json({ error: "conversation_unavailable" }, 500, headers);
      conversation = created.data;
    }
    const { data: message, error: msgError } = await db.from("tenant_messages").insert({ conversation_id: conversation.id, tenant_id: auth.tenantId, sender_type: "visitor", sender_id: null, visitor_id: visitor.id, body: parsed.data.message }).select("id,body,created_at,sender_type").single();
    if (msgError || !message) return json({ error: "message_send_failed" }, 500, headers);
    await db.from("tenant_conversations").update({ last_message_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", conversation.id).eq("tenant_id", auth.tenantId);
    return json({ data: { message } }, 201, headers);
  }
  return json({ error: "unknown_action", allowedActions: ["session", "messages", "send"] }, 400, headers);
}
export const Route = createFileRoute("/api/v1/chat")({ server: { handlers: {
  OPTIONS: async ({ request }) => handler(request),
  GET: async ({ request }) => handler(request),
  POST: async ({ request }) => handler(request),
} } });

import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const ALLOWED_ORIGINS = new Set(["https://chat.eloogo.app", "http://localhost:4173", "http://127.0.0.1:4173"]);
const isAllowedOrigin = (origin: string) => {
  if (ALLOWED_ORIGINS.has(origin)) return true;
  try { const host = new URL(origin).hostname; return host === "eloogo-chat.pages.dev" || host.endsWith(".eloogo-chat.pages.dev"); } catch { return false; }
};
const json = (data: unknown, status = 200, origin = "https://chat.eloogo.app") => new Response(JSON.stringify(data), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin", "Cache-Control": "no-store" },
});
async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((v) => v.toString(16).padStart(2, "0")).join("");
}
const validToken = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const clean = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";
Deno.serve(async (req) => {
  const origin = req.headers.get("origin") || "";
  if (req.method === "OPTIONS") {
    if (origin && !isAllowedOrigin(origin)) return new Response(null, { status: 403 });
    return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": origin || "https://chat.eloogo.app", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" } });
  }
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);
  if (origin && !ALLOWED_ORIGINS.has(origin)) return json({ error: "Origine non autorisée." }, 403);
  const corsOrigin = origin || "https://chat.eloogo.app";
  try {
    const body = await req.json();
    const action = clean(body.action, 20);
    const slug = clean(body.slug, 60).toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/.test(slug)) return json({ error: "Lien de chat invalide." }, 400, corsOrigin);
    const { data: settings, error: settingsError } = await admin.from("organization_settings")
      .select("organization_id,brand_name,brand_logo_path,brand_primary_color,welcome_message,public_chat_enabled,public_slug")
      .eq("public_slug", slug).maybeSingle();
    if (settingsError) throw settingsError;
    if (!settings || !settings.public_chat_enabled || !settings.public_slug) return json({ error: "Le chat de cette entreprise n'est pas disponible actuellement." }, 404, corsOrigin);
    const { data: org, error: orgError } = await admin.from("organizations").select("id,name,status").eq("id", settings.organization_id).maybeSingle();
    if (orgError) throw orgError;
    if (!org || org.status !== "active") return json({ error: "Cette entreprise n'est pas disponible actuellement." }, 404, corsOrigin);
    const logoResult = settings.brand_logo_path ? await admin.storage.from("eloogo-chat-assets").createSignedUrl(settings.brand_logo_path, 1800) : { data: null };
    const brand = { name: settings.brand_name || org.name, color: settings.brand_primary_color || "#2563eb", welcome: settings.welcome_message || "Bonjour ! Comment pouvons-nous vous aider ?", logoUrl: logoResult.data?.signedUrl || null };
    if (action === "config") return json({ brand }, 200, corsOrigin);
    const visitorToken = body.visitorToken;
    if (!validToken(visitorToken)) return json({ error: "Session visiteur invalide." }, 400, corsOrigin);
    const tokenHash = await sha256(visitorToken);
    const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const ipHash = await sha256("eloogo-chat-ip:" + org.id + ":" + ip);
    if (action === "start") {
      const { data: allowed, error: limitError } = await admin.rpc("consume_chat_rate_limit", { p_organization_id: org.id, p_visitor_token_hash: tokenHash, p_limit: 10, p_window_seconds: 300 });
      if (limitError) throw limitError;
      if (!allowed) return json({ error: "Trop de tentatives. Réessayez dans quelques minutes." }, 429, corsOrigin);
      const { data: ipAllowed, error: ipLimitError } = await admin.rpc("consume_chat_rate_limit", { p_organization_id: org.id, p_visitor_token_hash: ipHash, p_limit: 60, p_window_seconds: 300 });
      if (ipLimitError) throw ipLimitError;
      if (!ipAllowed) return json({ error: "Trop de demandes depuis ce réseau. Réessayez dans quelques minutes." }, 429, corsOrigin);
      let { data: conversation, error: convError } = await admin.from("conversations")
        .select("id,status").eq("organization_id", org.id).eq("visitor_token_hash", tokenHash).in("status", ["open", "pending"]).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (convError) throw convError;
      if (!conversation) {
        const name = clean(body.name, 100) || null;
        const email = clean(body.email, 254).toLowerCase() || null;
        const { data: contact, error: contactError } = await admin.from("customer_contacts")
          .upsert({ organization_id: org.id, external_ref: tokenHash, display_name: name, email }, { onConflict: "organization_id,external_ref" })
          .select("id").single();
        if (contactError) throw contactError;
        const { data: created, error: createError } = await admin.from("conversations").insert({
          organization_id: org.id, contact_id: contact.id, channel: "web", status: "open",
          visitor_token_hash: tokenHash, subject: "Chat du site web",
        }).select("id,status").single();
        if (createError) throw createError;
        conversation = created;
      }
      return json({ conversationId: conversation.id, status: conversation.status, brand }, 200, corsOrigin);
    }
    const conversationId = clean(body.conversationId, 80);
    if (!/^[0-9a-f-]{36}$/i.test(conversationId)) return json({ error: "Conversation invalide." }, 400, corsOrigin);
    const { data: conversation, error: conversationError } = await admin.from("conversations")
      .select("id,status").eq("id", conversationId).eq("organization_id", org.id).eq("visitor_token_hash", tokenHash).maybeSingle();
    if (conversationError) throw conversationError;
    if (!conversation) return json({ error: "Conversation introuvable pour cette session." }, 404, corsOrigin);
    if (action === "messages") {
      const { data: messages, error } = await admin.from("messages").select("id,body,sender_kind,created_at,attachments")
        .eq("organization_id", org.id).eq("conversation_id", conversation.id).is("deleted_at", null).order("created_at", { ascending: true }).limit(100);
      if (error) throw error;
      return json({ messages: messages || [], status: conversation.status }, 200, corsOrigin);
    }
    if (action === "send") {
      if (conversation.status === "closed" || conversation.status === "resolved") return json({ error: "Cette conversation est terminée. Ouvrez une nouvelle conversation pour nous écrire." }, 409, corsOrigin);
      const message = clean(body.message, 5000);
      if (!message) return json({ error: "Écrivez un message avant de l'envoyer." }, 400, corsOrigin);
      const { data: allowed, error: limitError } = await admin.rpc("consume_chat_rate_limit", { p_organization_id: org.id, p_visitor_token_hash: tokenHash, p_limit: 20, p_window_seconds: 300 });
      if (limitError) throw limitError;
      if (!allowed) return json({ error: "Vous envoyez des messages trop rapidement. Réessayez dans quelques minutes." }, 429, corsOrigin);
      const { data: ipAllowed, error: ipLimitError } = await admin.rpc("consume_chat_rate_limit", { p_organization_id: org.id, p_visitor_token_hash: ipHash, p_limit: 60, p_window_seconds: 300 });
      if (ipLimitError) throw ipLimitError;
      if (!ipAllowed) return json({ error: "Trop de demandes depuis ce réseau. Réessayez dans quelques minutes." }, 429, corsOrigin);
      const { data: saved, error: saveError } = await admin.from("messages").insert({
        conversation_id: conversation.id, organization_id: org.id, sender_kind: "customer", body: message,
        attachments: [], client_message_id: crypto.randomUUID(),
      }).select("id,body,sender_kind,created_at").single();
      if (saveError) throw saveError;
      const { error: updateError } = await admin.from("conversations").update({ last_message_at: saved.created_at, updated_at: saved.created_at }).eq("id", conversation.id).eq("organization_id", org.id);
      if (updateError) throw updateError;
      return json({ message: saved }, 200, corsOrigin);
    }
    return json({ error: "Action inconnue." }, 400, corsOrigin);
  } catch (error) {
    console.error("public-chat error", error);
    return json({ error: "Le service de chat rencontre un problème. Réessayez plus tard." }, 500, origin && isAllowedOrigin(origin) ? origin : "https://chat.eloogo.app");
  }
});
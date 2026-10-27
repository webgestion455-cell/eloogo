import { createClient } from "npm:@supabase/supabase-js@2";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const DEFAULT_ORIGIN = "https://chat.eloogo.app";
const ALLOWED_ORIGINS = new Set([DEFAULT_ORIGIN, "http://localhost:4173", "http://127.0.0.1:4173"]);
const isAllowedOrigin = (origin: string) => {
  if (ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const host = new URL(origin).hostname;
    return host === "eloogo-chat.pages.dev" || host.endsWith(".eloogo-chat.pages.dev");
  } catch { return false; }
};
const corsHeaders = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const json = (data: unknown, status = 200, origin = DEFAULT_ORIGIN) => new Response(JSON.stringify(data), {
  status,
  headers: { ...corsHeaders(origin), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});
Deno.serve(async (req) => {
  const origin = req.headers.get("origin") || "";
  if (req.method === "OPTIONS") {
    if (origin && !isAllowedOrigin(origin)) return new Response(null, { status: 403 });
    return new Response(null, { status: 204, headers: corsHeaders(origin || DEFAULT_ORIGIN) });
  }
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405, isAllowedOrigin(origin) ? origin : DEFAULT_ORIGIN);
  if (origin && !isAllowedOrigin(origin)) return json({ error: "Origine non autorisée." }, 403, DEFAULT_ORIGIN);
  const corsOrigin = origin || DEFAULT_ORIGIN;
  const reply = (data: unknown, status = 200) => json(data, status, corsOrigin);
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return reply({ error: "Connexion requise." }, 401);
  try {
    const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    const user = userData?.user;
    if (userError || !user || !user.email) return reply({ error: "Session invalide. Reconnectez-vous." }, 401);
    const body = await req.json();
    const tokenHash = typeof body.tokenHash === "string" ? body.tokenHash : "";
    if (!/^[a-f0-9]{64}$/.test(tokenHash)) return reply({ error: "Lien d'invitation invalide." }, 400);
    const { data: invite, error: inviteError } = await admin.from("organization_invitations")
      .select("id,organization_id,email,role,expires_at,accepted_at,revoked_at")
      .eq("token_hash", tokenHash).maybeSingle();
    if (inviteError) throw inviteError;
    if (!invite || invite.revoked_at || new Date(invite.expires_at).getTime() <= Date.now()) return reply({ error: "Invitation invalide ou expirée." }, 400);
    if (invite.email.toLowerCase() !== user.email.toLowerCase()) return reply({ error: "Connectez-vous avec l'adresse e-mail à laquelle l'invitation a été envoyée." }, 403);
    if (invite.accepted_at) {
      const { data: existing } = await admin.from("organization_members").select("user_id").eq("organization_id", invite.organization_id).eq("user_id", user.id).eq("status", "active").maybeSingle();
      if (existing) return reply({ success: true, organizationId: invite.organization_id });
      return reply({ error: "Cette invitation a déjà été utilisée." }, 409);
    }
    const { error: memberError } = await admin.from("organization_members").upsert({
      organization_id: invite.organization_id, user_id: user.id, role: invite.role, status: "active"
    }, { onConflict: "organization_id,user_id" });
    if (memberError) throw memberError;
    const { data: updatedInvite, error: updateError } = await admin.from("organization_invitations")
      .update({ accepted_at: new Date().toISOString() }).eq("id", invite.id).is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString()).select("id").maybeSingle();
    if (updateError) throw updateError;
    if (!updatedInvite) {
      const { data: existing } = await admin.from("organization_members").select("user_id").eq("organization_id", invite.organization_id).eq("user_id", user.id).eq("status", "active").maybeSingle();
      if (!existing) return reply({ error: "L'invitation a expiré ou a été révoquée." }, 409);
    }
    return reply({ success: true, organizationId: invite.organization_id });
  } catch (error) {
    console.error("accept-chat-invitation error", error);
    return reply({ error: "Impossible d'accepter cette invitation pour le moment." }, 500);
  }
});
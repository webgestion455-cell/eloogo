import { createClient } from "npm:@supabase/supabase-js@2";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Connexion requise." }, 401);
  try {
    const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    const user = userData?.user;
    if (userError || !user || !user.email) return json({ error: "Session invalide. Reconnectez-vous." }, 401);
    const body = await req.json();
    const tokenHash = typeof body.tokenHash === "string" ? body.tokenHash : "";
    if (!/^[a-f0-9]{64}$/.test(tokenHash)) return json({ error: "Lien d'invitation invalide." }, 400);
    const { data: invite, error: inviteError } = await admin.from("organization_invitations")
      .select("id,organization_id,email,role,expires_at,accepted_at,revoked_at")
      .eq("token_hash", tokenHash).maybeSingle();
    if (inviteError) throw inviteError;
    if (!invite || invite.revoked_at || new Date(invite.expires_at).getTime() <= Date.now()) return json({ error: "Invitation invalide ou expirée." }, 400);
    if (invite.email.toLowerCase() !== user.email.toLowerCase()) return json({ error: "Connectez-vous avec l'adresse e-mail à laquelle l'invitation a été envoyée." }, 403);
    if (invite.accepted_at) {
      const { data: existing } = await admin.from("organization_members").select("user_id").eq("organization_id", invite.organization_id).eq("user_id", user.id).eq("status", "active").maybeSingle();
      if (existing) return json({ success: true, organizationId: invite.organization_id });
      return json({ error: "Cette invitation a déjà été utilisée." }, 409);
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
      if (!existing) return json({ error: "L'invitation a expiré ou a été révoquée." }, 409);
    }
    return json({ success: true, organizationId: invite.organization_id });
  } catch (error) {
    console.error("accept-chat-invitation error", error);
    return json({ error: "Impossible d'accepter cette invitation pour le moment." }, 500);
  }
});
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigins = new Set(["https://eloogo.app", "https://www.eloogo.app"]);
const corsHeaders = (origin: string) => ({
  "Access-Control-Allow-Origin": allowedOrigins.has(origin) ? origin : "https://eloogo.app",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const json = (status: number, body: Record<string, unknown>, origin = "") =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(origin), "Content-Type": "application/json" } });
const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[ch] ?? ch));
const sha256 = async (value: string) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};
const randomToken = () => [...crypto.getRandomValues(new Uint8Array(32))]
  .map((byte) => byte.toString(16).padStart(2, "0")).join("");
const departmentLabels: Record<string, string> = {
  support: "Support client & assistance",
  customer_success: "Expérience & réussite client",
  security: "Cybersécurité & anti-phishing",
  compliance: "Conformité & contrôle interne",
  technical: "Support technique & infrastructure",
  product: "Produit & innovation",
  finance: "Direction financière & comptabilité",
  operations: "Opérations & administration plateforme",
  planning: "Planification & gestion de projets",
  communications: "Communication institutionnelle & relations publiques",
  marketing: "Marketing & acquisition",
  sales_partnerships: "Développement commercial & partenariats",
  human_resources: "Ressources humaines & administration du personnel",
  recruitment: "Recrutement & gestion des talents",
};
function invitationEmail(name: string, title: string, departments: string[], url: string) {
  const rows = departments.map((department) =>
    '<tr><td style="padding:11px 14px;border-bottom:1px solid #eee;font-size:14px;color:#333">' +
    escapeHtml(departmentLabels[department] ?? department) + "</td></tr>"
  ).join("");
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><title>Invitation ElooGo</title></head>
<body style="margin:0;padding:0;background:#f6f7fb;font-family:Arial,Helvetica,sans-serif;color:#171717">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 12px;background:#f6f7fb"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border:1px solid #e9eaf0;border-radius:22px;overflow:hidden">
<tr><td style="padding:26px 32px;background:#111827"><div style="font-size:25px;font-weight:800;letter-spacing:-1px;color:#fff">Eloo<span style="color:#ec4899">Go</span></div><div style="margin-top:7px;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#cbd5e1">Équipe & opérations</div></td></tr>
<tr><td style="padding:34px 32px 12px"><div style="display:inline-block;padding:7px 11px;border-radius:99px;background:#fce7f3;color:#be185d;font-size:11px;font-weight:700;letter-spacing:.7px;text-transform:uppercase">Invitation officielle</div>
<h1 style="margin:18px 0 10px;font-size:27px;line-height:1.2;letter-spacing:-.7px">Bienvenue dans l’équipe ElooGo</h1>
<p style="margin:0;font-size:15px;line-height:1.75;color:#52525b">Bonjour ${escapeHtml(name)},<br>Vous êtes invité(e) à rejoindre l’équipe qui accompagne et fait évoluer ElooGo. Nous sommes heureux de vous accueillir.</p>
</td></tr>
<tr><td style="padding:18px 32px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #ececf1;border-radius:14px;overflow:hidden"><tr><td style="padding:13px 14px;background:#fafafa;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#71717a">Votre affectation</td></tr><tr><td style="padding:14px;font-size:14px;color:#18181b"><strong>Nom</strong><br>${escapeHtml(name)}${title ? '<div style="margin-top:8px"><strong>Fonction</strong><br>' + escapeHtml(title) + "</div>" : ""}</td></tr><tr><td style="padding:0 14px 5px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0">${rows}</table></td></tr></table></td></tr>
<tr><td align="center" style="padding:18px 32px 12px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:15px 28px;border-radius:12px;background:#db2777;color:#fff;text-decoration:none;font-size:15px;font-weight:700">Accepter mon invitation</a></td></tr>
<tr><td style="padding:14px 32px 30px"><p style="margin:0 0 12px;text-align:center;font-size:12px;line-height:1.6;color:#71717a">Ce lien personnel est valable pendant 7 jours. Après acceptation, vous vérifierez votre adresse e-mail avec un code sécurisé, choisirez votre mot de passe et accéderez uniquement aux outils associés à vos départements.</p>
<p style="margin:0;font-size:12px;line-height:1.6;color:#71717a">Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br><a href="${escapeHtml(url)}" style="color:#be185d;word-break:break-all">${escapeHtml(url)}</a></p></td></tr>
<tr><td style="padding:18px 32px;background:#fafafa;border-top:1px solid #eee;font-size:11px;line-height:1.7;color:#a1a1aa">Vous n’attendiez pas cette invitation ? Vous pouvez ignorer cet e-mail. Aucun accès ne sera activé sans votre acceptation et la vérification de votre adresse.<br><strong style="color:#71717a">ElooGo</strong> · Équipe plateforme</td></tr>
</table></td></tr></table></body></html>`;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(origin) });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" }, origin);
  if (origin && !allowedOrigins.has(origin)) return json(403, { error: "origin_not_allowed" }, origin);
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) return json(401, { error: "not_authenticated" }, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const sendpositoryKey = Deno.env.get("SENDPOSITORY_API_KEY") ?? "";
  if (!supabaseUrl || !anonKey || !serviceKey || !sendpositoryKey) return json(500, { error: "server_configuration_error" }, origin);

  const caller = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: userError } = await caller.auth.getUser(token);
  if (userError || !userData.user) return json(401, { error: "not_authenticated" }, origin);
  const { data: isAdmin, error: roleError } = await caller.rpc("claim_platform_admin");
  if (roleError || isAdmin !== true) return json(403, { error: "forbidden" }, origin);

  let payload: { email?: string; displayName?: string; departments?: unknown; department?: string; professionalTitle?: string };
  try { payload = await req.json(); } catch { return json(400, { error: "invalid_json" }, origin); }
  const email = String(payload.email ?? "").trim().toLowerCase();
  const displayName = String(payload.displayName ?? "").trim().slice(0, 120);
  const professionalTitle = String(payload.professionalTitle ?? "").trim().slice(0, 120);
  const allowed = new Set(["support","customer_success","security","compliance","technical","product","finance","operations","planning","communications","marketing","sales_partnerships","human_resources","recruitment"]);
  const rawDepartments = Array.isArray(payload.departments) ? payload.departments : [payload.department ?? "support"];
  const departments = [...new Set(rawDepartments.map((value) => String(value ?? "").trim()))];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json(400, { error: "invalid_email" }, origin);
  if (displayName.length < 2) return json(400, { error: "invalid_name" }, origin);
  if (!departments.length || departments.some((department) => !allowed.has(department))) return json(400, { error: "invalid_department" }, origin);

  // A staff member receives no permissions until they accept the invitation and verify their email.
  const rawToken = randomToken();
  const tokenHash = await sha256(rawToken);
  const { error: expireError } = await admin.from("platform_staff_invitations")
    .update({ expires_at: new Date().toISOString() })
    .eq("email", email).is("accepted_at", null);
  if (expireError) {
    console.error("invite-platform-staff: previous invitation expiry failed", expireError.message);
    return json(500, { error: "invitation_store_failed" }, origin);
  }
  const { data: invitation, error: storeError } = await admin.from("platform_staff_invitations").insert({
    token_hash: tokenHash,
    email,
    display_name: displayName,
    departments,
    invited_by: userData.user.id,
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    email_title: professionalTitle || null,
    email_signoff: null,
  }).select("id").single();
  if (storeError || !invitation) {
    console.error("invite-platform-staff: invitation store failed", storeError?.message);
    return json(500, { error: "invitation_store_failed" }, origin);
  }

  const inviteUrl = `https://eloogo.app/platform-staff-invite/${rawToken}`;
  const html = invitationEmail(displayName, professionalTitle, departments, inviteUrl);
  const configuredFrom = Deno.env.get("EMAIL_FROM_NOREPLY") ?? "ElooGo <no-reply@mail.eloogo.app>";
  const fromMatch = configuredFrom.match(/^(.*?)\s*<([^<>]+)>$/);
  const from = (fromMatch ? `${(fromMatch[1] || "ElooGo").trim().slice(0, 120)} <${(fromMatch[2] || "").trim()}>` : configuredFrom).trim();
  const response = await fetch("https://api.sendpository.com/v1/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${sendpositoryKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `platform-staff-invitation/${invitation.id}`,
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject: "ElooGo — Votre invitation à rejoindre l’équipe",
      text: `Bonjour ${displayName}, vous êtes invité(e) à rejoindre l’équipe ElooGo. Acceptez votre invitation : ${inviteUrl}. Ce lien est valable 7 jours.`,
      html,
    }),
  });
  if (!response.ok) {
    const detail = await response.text();
    console.error("invite-platform-staff: Sendpository delivery failed", response.status, detail.slice(0, 1000));
    await admin.from("platform_staff_invitations").update({ expires_at: new Date().toISOString() }).eq("id", invitation.id);
    return json(502, { error: "invite_delivery_failed" }, origin);
  }
  return json(200, {
    ok: true,
    message: "Invitation ElooGo envoyée. Les accès seront activés après acceptation et vérification de l’adresse e-mail.",
  }, origin);
});

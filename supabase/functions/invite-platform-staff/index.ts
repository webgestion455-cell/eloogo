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
  if (!supabaseUrl || !anonKey || !serviceKey) return json(500, { error: "server_configuration_error" }, origin);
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
  const allowed = new Set(["support", "recruitment", "finance", "operations", "product"]);
  const rawDepartments = Array.isArray(payload.departments) ? payload.departments : [payload.department ?? "support"];
  const departments = [...new Set(rawDepartments.map((value) => String(value ?? "").trim()))];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json(400, { error: "invalid_email" }, origin);
  if (displayName.length < 2) return json(400, { error: "invalid_name" }, origin);
  if (!departments.length || departments.some((department) => !allowed.has(department))) return json(400, { error: "invalid_department" }, origin);

  let targetUserId: string | null = null;
  let existingUser = false;
  const primaryDepartment = departments[0];
  const metadata = { full_name: displayName, platform_staff_department: primaryDepartment, platform_staff_departments: departments };
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: "https://eloogo.app/auth",
    data: metadata,
  });
  if (!inviteError && invited.user) {
    targetUserId = invited.user.id;
  } else {
    const message = inviteError?.message ?? "invite_failed";
    if (!/already|registered|exists/i.test(message)) {
      console.error("invite-platform-staff: invite provider error", message);
      return json(502, { error: "invite_delivery_failed" }, origin);
    }
    for (let page = 1; page <= 20 && !targetUserId; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) {
        console.error("invite-platform-staff: existing user lookup failed", error.message);
        return json(500, { error: "existing_user_lookup_failed" }, origin);
      }
      const found = data.users.find((user) => user.email?.toLowerCase() === email);
      if (found) targetUserId = found.id;
      if (data.users.length < 1000) break;
    }
    if (!targetUserId) return json(409, { error: "user_exists_contact_support" }, origin);
    existingUser = true;
    const { error: metadataError } = await admin.auth.admin.updateUserById(targetUserId, { user_metadata: metadata });
    if (metadataError) {
      console.error("invite-platform-staff: metadata update failed", metadataError.message);
      return json(500, { error: "staff_setup_failed" }, origin);
    }
  }

  const { error: staffError } = await caller.rpc("admin_update_platform_staff_multi", {
    p_user: targetUserId, p_departments: departments, p_active: true,
  });
  if (staffError) {
    if (!existingUser && targetUserId) await admin.auth.admin.deleteUser(targetUserId);
    console.error("invite-platform-staff: staff setup failed", staffError.message);
    return json(500, { error: "staff_setup_failed" }, origin);
  }
  const { error: titleError } = await admin.from("platform_staff")
    .update({ email_title: professionalTitle || null, updated_at: new Date().toISOString() })
    .eq("user_id", targetUserId);
  if (titleError) {
    console.error("invite-platform-staff: professional title save failed", titleError.message);
    return json(500, { error: "staff_setup_failed" }, origin);
  }
  return json(200, { ok: true, existingUser, departments, professionalTitle, message: existingUser
    ? "Compte existant ajouté à l’équipe. Le collaborateur peut se connecter avec son compte ElooGo."
    : "Invitation envoyée par e-mail." }, origin);
});

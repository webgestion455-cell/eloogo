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
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req.headers.get("origin") ?? "") });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" }, req.headers.get("origin") ?? "");

  const origin = req.headers.get("origin") ?? "";
  if (origin && !["https://eloogo.app", "https://www.eloogo.app"].includes(origin)) {
    return json(403, { error: "origin_not_allowed" }, origin);
  }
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

  let payload: { email?: string; displayName?: string; department?: string; permissions?: string[] };
  try { payload = await req.json(); } catch { return json(400, { error: "invalid_json" }, origin); }
  const email = String(payload.email ?? "").trim().toLowerCase();
  const displayName = String(payload.displayName ?? "").trim().slice(0, 120);
  const department = String(payload.department ?? "");
  const allowed = new Set(["support", "recruitment", "finance", "operations"]);
  const permissions = department === "support" ? ["support.manage"] : department === "recruitment" ? ["opportunities.manage"] : department === "finance" ? ["finance.view"] : department === "operations" ? ["operations.view"] : [];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json(400, { error: "invalid_email" }, origin);
  if (displayName.length < 2) return json(400, { error: "invalid_name" }, origin);
  if (!allowed.has(department)) return json(400, { error: "invalid_department" }, origin);

  const redirectTo = "https://eloogo.app/auth";
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo,
    data: { full_name: displayName, platform_staff_department: department },
  });
  if (inviteError || !invited.user) {
    const message = inviteError?.message ?? "invite_failed";
    const alreadyExists = /already|registered|exists/i.test(message);
    return json(alreadyExists ? 409 : 400, { error: alreadyExists ? "user_already_exists" : "invite_failed" }, origin);
  }

  const { error: staffError } = await caller.rpc("admin_update_platform_staff", {
    p_user: invited.user.id, p_department: department, p_permissions: permissions, p_active: true,
  });
  if (staffError) {
    await admin.auth.admin.deleteUser(invited.user.id);
    return json(500, { error: "staff_setup_failed" }, origin);
  }
  return json(200, { ok: true, message: "Invitation envoyée" }, origin);
});

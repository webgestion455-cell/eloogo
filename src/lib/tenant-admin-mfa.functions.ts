import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const inputSchema = z.object({ accessToken: z.string().min(20).max(4096), slug: z.string().min(3).max(40) });
const challengeKey = (tenantId: string, userId: string, sessionId: string) => `tenant-admin-mfa:${tenantId}:${userId}:${sessionId}`;

async function sha(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function sessionIdFromToken(token: string): string | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="))) as { session_id?: unknown };
    return typeof payload.session_id === "string" ? payload.session_id : null;
  } catch { return null; }
}

async function context(data: z.infer<typeof inputSchema>) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: auth, error: authError } = await supabaseAdmin.auth.getUser(data.accessToken);
  const user = auth.user;
  const sessionId = sessionIdFromToken(data.accessToken);
  if (authError || !user || !sessionId) return null;

  // An administrator without an email must be blocked, never silently exempted.
  const email = user.email ?? "";
  const { data: tenant, error: tenantError } = await supabaseAdmin.from("tenants")
    .select("id,name,slug,sector,status").eq("slug", data.slug).maybeSingle();
  if (tenantError || !tenant || tenant.sector === "live_chat") return null;
  const { data: member, error: memberError } = await supabaseAdmin.from("tenant_members")
    .select("role").eq("user_id", user.id).eq("tenant_id", tenant.id).maybeSingle();
  if (memberError || !member) return null;

  let isAdmin = member.role === "owner";
  if (!isAdmin) {
    const { data: permissions, error } = await supabaseAdmin.from("role_permissions").select("permission")
      .eq("sector", tenant.sector).eq("role", member.role).in("permission", ["settings.manage", "team.manage", "school.manage"]);
    if (error) return null;
    isAdmin = (permissions ?? []).length > 0;
  }
  return { supabaseAdmin, user, email, tenant, sessionId, isAdmin };
}

function maskEmail(email: string) {
  const [name, domain] = email.split("@");
  if (!domain) return "votre adresse e-mail";
  return `${(name ?? "").slice(0, 2)}•••@${domain}`;
}

export const getTenantAdminMfaStatus = createServerFn({ method: "POST" })
  .inputValidator((value: unknown) => inputSchema.parse(value))
  .handler(async ({ data }) => {
    const ctx = await context(data);
    if (!ctx) return { required: false, verified: false };
    if (!ctx.isAdmin) return { required: false, verified: true };
    const { data: verified, error } = await ctx.supabaseAdmin.from("tenant_admin_mfa_sessions").select("expires_at")
      .eq("tenant_id", ctx.tenant.id).eq("user_id", ctx.user.id).eq("session_id", ctx.sessionId)
      .gt("expires_at", new Date().toISOString()).maybeSingle();
    if (error) return { required: true, verified: false };
    return { required: true, verified: Boolean(verified) };
  });

export const startTenantAdminMfa = createServerFn({ method: "POST" })
  .inputValidator((value: unknown) => inputSchema.parse(value))
  .handler(async ({ data }) => {
    const ctx = await context(data);
    if (!ctx || !ctx.isAdmin) return { ok: false as const, reason: "forbidden" as const };
    if (!ctx.email) return { ok: false as const, reason: "email_missing" as const };
    const key = process.env["RESEND_API_KEY"];
    if (!key) return { ok: false as const, reason: "email_not_configured" as const };
    const challenge = challengeKey(ctx.tenant.id, ctx.user.id, ctx.sessionId);
    const { data: previous, error: previousError } = await ctx.supabaseAdmin.from("email_otps")
      .select("sent_count,updated_at").eq("email", challenge).maybeSingle();
    if (previousError) return { ok: false as const, reason: "provider_error" as const };
    const withinHour = Boolean(previous && Date.now() - new Date(previous.updated_at).getTime() < 3600000);
    const recentCount = withinHour ? previous!.sent_count : 0;
    if (recentCount >= 5) return { ok: false as const, reason: "rate_limited" as const };
    if (previous && Date.now() - new Date(previous.updated_at).getTime() < 30000)
      return { ok: true as const, emailHint: maskEmail(ctx.email), throttled: true as const };

    const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1000000).padStart(6, "0");
    const { error: saveError } = await ctx.supabaseAdmin.from("email_otps").upsert({
      email: challenge,
      code_hash: await sha(`${ctx.user.id}:${ctx.tenant.id}:${ctx.sessionId}:${code}`),
      attempts: 0,
      sent_count: recentCount + 1,
      expires_at: new Date(Date.now() + 600000).toISOString(),
      updated_at: new Date().toISOString(),
    });
    if (saveError) return { ok: false as const, reason: "provider_error" as const };

    const safeName = String(ctx.user.user_metadata?.["full_name"] ?? ctx.user.user_metadata?.["name"] ?? "").replace(/[&<>"']/g, "");
    const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f7f7f8;padding:28px 12px;font-family:Arial,sans-serif;color:#171717"><table role="presentation" width="100%"><tr><td align="center"><table role="presentation" width="100%" style="max-width:520px;background:#fff;border:1px solid #e8e8eb;border-radius:18px;overflow:hidden"><tr><td style="background:#111;padding:24px 28px;color:#fff;font-size:20px;font-weight:700">ElooGo · Sécurité</td></tr><tr><td style="padding:30px 28px"><p style="font-size:13px;color:#777;text-transform:uppercase;letter-spacing:1px">Vérification de connexion</p><h1 style="font-size:24px;margin:0 0 12px">Code de sécurité</h1><p style="font-size:15px;line-height:1.6;color:#555">Bonjour ${safeName}, confirmez votre accès administrateur à l’établissement <b>${ctx.tenant.name.replace(/[&<>"']/g, "")}</b>.</p><p style="margin:24px 0;text-align:center;font-size:32px;font-weight:800;letter-spacing:9px;background:#f4f4f5;padding:18px;border-radius:12px">${code}</p><p style="font-size:12px;color:#777">Ce code expire dans 10 minutes et ne peut être utilisé qu’une seule fois. Ne le communiquez à personne.</p></td></tr></table></td></tr></table></body></html>`;
    const from = process.env["EMAIL_FROM_NOREPLY"] ?? "ElooGo <no-reply@eloogo.app>";
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [ctx.email], subject: "Votre code de sécurité ElooGo", html }),
    });
    if (!response.ok) {
      console.error("tenant admin MFA email failed", response.status, await response.text());
      await ctx.supabaseAdmin.from("email_otps").delete().eq("email", challenge);
      return { ok: false as const, reason: "email_delivery_failed" as const };
    }
    return { ok: true as const, emailHint: maskEmail(ctx.email) };
  });

export const verifyTenantAdminMfa = createServerFn({ method: "POST" })
  .inputValidator((value: unknown) => z.object({ ...inputSchema.shape, code: z.string().regex(/^\d{6}$/) }).parse(value))
  .handler(async ({ data }) => {
    const ctx = await context(data);
    if (!ctx || !ctx.isAdmin) return { ok: false as const, reason: "forbidden" as const };
    const challenge = challengeKey(ctx.tenant.id, ctx.user.id, ctx.sessionId);
    const { data: row, error } = await ctx.supabaseAdmin.from("email_otps").select("code_hash,attempts,expires_at")
      .eq("email", challenge).maybeSingle();
    if (error || !row || new Date(row.expires_at).getTime() <= Date.now()) return { ok: false as const, reason: "expired" as const };
    if (row.attempts >= 5) return { ok: false as const, reason: "too_many" as const };
    const expected = await sha(`${ctx.user.id}:${ctx.tenant.id}:${ctx.sessionId}:${data.code}`);
    if (row.code_hash !== expected) {
      await ctx.supabaseAdmin.from("email_otps").update({ attempts: row.attempts + 1 }).eq("email", challenge);
      return { ok: false as const, reason: "invalid" as const };
    }
    const { error: saveError } = await ctx.supabaseAdmin.from("tenant_admin_mfa_sessions").upsert({
      tenant_id: ctx.tenant.id,
      user_id: ctx.user.id,
      session_id: ctx.sessionId,
      verified_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 12 * 3600000).toISOString(),
    });
    if (saveError) return { ok: false as const, reason: "provider_error" as const };
    await ctx.supabaseAdmin.from("email_otps").delete().eq("email", challenge);
    return { ok: true as const };
  });

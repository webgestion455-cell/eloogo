import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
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
  // Resolve the tenant through the same authenticated membership RPC used by
  // the "Mes espaces" screen. A slug-only REST lookup was intermittently returning
  // an empty result in production even though the membership RPC returned the space.
  const supabaseUrl = process.env["SUPABASE_URL"];
  const publishableKey = process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (!supabaseUrl || !publishableKey) return null;
  const userClient = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: "Bearer " + data.accessToken } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: memberships, error: memberListError } = await userClient.rpc("my_tenants_for_selection");
  if (memberListError || !memberships?.length) return null;
  const selected = memberships.find((item) => item.slug === data.slug);
  if (!selected) return null;
  const tenant = {
    id: selected.id,
    name: selected.name,
    slug: selected.slug,
    sector: selected.sector,
    status: "active",
  };
  const member = { role: selected.role };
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
    if (!ctx) return { required: false, verified: false, available: false };
    if (!ctx.isAdmin) return { required: false, verified: true, available: true };
    const { data: verified, error } = await ctx.supabaseAdmin.from("tenant_admin_mfa_sessions").select("expires_at")
      .eq("tenant_id", ctx.tenant.id).eq("user_id", ctx.user.id).eq("session_id", ctx.sessionId)
      .gt("expires_at", new Date().toISOString()).maybeSingle();
    if (error) return { required: true, verified: false, available: true };
    return { required: true, verified: Boolean(verified), available: true };
  });

export const startTenantAdminMfa = createServerFn({ method: "POST" })
  .inputValidator((value: unknown) => inputSchema.parse(value))
  .handler(async ({ data }) => {
    const ctx = await context(data);
    if (!ctx || !ctx.isAdmin) return { ok: false as const, reason: "forbidden" as const };
    if (!ctx.email) return { ok: false as const, reason: "email_missing" as const };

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

    const safeName = String(ctx.user.user_metadata?.["full_name"] ?? ctx.user.user_metadata?.["name"] ?? "Administrateur").replace(/[&<>"']/g, "");
    const safeTenant = String(ctx.tenant.name ?? "votre établissement").replace(/[&<>"']/g, "");
    const html = `<!doctype html><html lang="fr" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><title>Code de sécurité ElooGo</title><style>body{margin:0!important;padding:0!important;width:100%!important}table{border-collapse:collapse} @media screen and (max-width:480px){.eg-outer{padding:16px 8px!important}.eg-header{padding:24px 20px!important}.eg-content{padding:28px 20px!important}.eg-code{font-size:28px!important;letter-spacing:6px!important}}</style></head><body style="margin:0;padding:0;background:#ffffff;font-family:'Helvetica Neue',Arial,sans-serif;color:#0a0a0a"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="eg-outer" style="width:100%;background:#ffffff;padding:32px 12px"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;max-width:520px;background:#ffffff;border:1px solid #eeeeee;border-radius:24px;overflow:hidden"><tr><td class="eg-header" style="padding:28px 32px;background:#0a0a0a"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="vertical-align:middle;padding-right:14px"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td align="center" style="width:44px;height:44px;background:#ec4899;border-radius:12px;color:#ffffff;font-size:17px;font-weight:800">E</td></tr></table></td><td style="vertical-align:middle;color:#ffffff;font-size:22px;line-height:1.3;font-weight:800">Eloo<span style="color:#ec4899">Go</span></td></tr></table></td></tr><tr><td class="eg-content" style="padding:36px 32px 28px"><p style="margin:0 0 10px;color:#ec4899;font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase">Protection du compte</p><h1 style="margin:0 0 14px;color:#0a0a0a;font-size:24px;font-weight:800;line-height:1.3">Confirmez votre connexion</h1><p style="margin:0 0 22px;font-size:15px;line-height:1.7;color:#555555">Bonjour ${safeName}, une connexion à l’espace administrateur de <strong>${safeTenant}</strong> nécessite une vérification supplémentaire.</p><p style="margin:0 0 8px;color:#555;font-size:13px;text-align:center">Votre code de sécurité</p><div class="eg-code" style="margin:0 0 22px;text-align:center;font-size:34px;font-weight:800;letter-spacing:9px;color:#0a0a0a;background:#f7f7f8;border:1px solid #eeeeee;border-radius:14px;padding:18px 12px">${code}</div><p style="margin:0 0 12px;font-size:13px;line-height:1.7;color:#555">Ce code expire dans <strong>10 minutes</strong> et ne peut être utilisé qu’une seule fois. Ne le communiquez à personne, y compris à une personne se présentant comme membre de l’équipe ElooGo.</p><div style="margin-top:24px;padding-top:18px;border-top:1px solid #eeeeee;font-size:12px;line-height:1.7;color:#888">Si vous n’êtes pas à l’origine de cette connexion, ignorez cet e-mail et modifiez votre mot de passe dès que possible.<br><br><strong style="color:#333">Cordialement,<br>L’équipe ElooGo</strong></div></td></tr><tr><td style="padding:18px 32px;background:#fafafa;border-top:1px solid #eeeeee;color:#999;font-size:11px;line-height:1.6;text-align:center">ElooGo · Sécurité de votre espace professionnel<br>© ElooGo</td></tr></table></td></tr></table></body></html>`;
    const configuredFrom = process.env["EMAIL_FROM_NOREPLY"] ?? "no-reply@eloogo.app";
    const fromEmail = configuredFrom.match(/<([^>]+)>/)?.[1]?.trim() ?? configuredFrom.trim();
    const brevoKey = process.env["BREVO_API_KEY"];
    if (!brevoKey) {
      console.error("tenant admin MFA Brevo failed: BREVO_API_KEY is not configured");
      await ctx.supabaseAdmin.from("email_otps").delete().eq("email", challenge);
      return { ok: false as const, reason: "email_delivery_failed" as const };
    }
    let deliveryResponse: Response;
    try {
      deliveryResponse = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": brevoKey, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          sender: { name: "ElooGo", email: fromEmail },
          to: [{ email: ctx.email }],
          subject: "Votre code de sécurité ElooGo",
          htmlContent: html,
          textContent: `Votre code de sécurité ElooGo est ${code}. Il expire dans 10 minutes. Ne le partagez avec personne.`,
          headers: { "X-Mailin-customID": `eloogo-tenant-admin-mfa-${ctx.tenant.id}-${ctx.sessionId}` },
        }),
        signal: AbortSignal.timeout(20000),
      });
    } catch (error) {
      console.error("tenant admin MFA Brevo request failed", error instanceof Error ? error.message : "network_error");
      await ctx.supabaseAdmin.from("email_otps").delete().eq("email", challenge);
      return { ok: false as const, reason: "email_delivery_failed" as const };
    }
    if (!deliveryResponse.ok) {
      const providerError = await deliveryResponse.text().catch(() => "");
      console.error("tenant admin MFA Brevo rejected email", { status: deliveryResponse.status, error: providerError.slice(0, 500) });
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

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { sendEmail } from "@/lib/email-gateway.server";

/**
 * Sign-up email verification with a 4-digit code sent through the ElooGo Email Gateway.
 * Codes are hashed, expire after 10 minutes and allow 5 attempts. Responses never reveal
 * whether an email already has an account.
 */
const FROM = () => process.env["EMAIL_FROM_NOREPLY"] ?? "ElooGo <no-reply@eloogo.app>";

async function sendOtpRequest(_endpoint: string, init: RequestInit) {
  const payload = JSON.parse(String(init.body || "{}")) as {
    from?: string; to?: string[]; subject?: string; html?: string; text?: string; reply_to?: string | string[];
  };
  const from = String(payload.from || FROM());
  const parsedFrom = from.match(/^(.*)\\s*<([^<>]+)>$/);
  const replyTo = Array.isArray(payload.reply_to) ? payload.reply_to[0] : payload.reply_to;
  const headers = new Headers(init.headers);
  const result = await sendEmail({
    to: String(payload.to?.[0] || ""),
    subject: String(payload.subject || ""),
    htmlContent: String(payload.html || ""),
    textContent: String(payload.text || ""),
    sender: { name: (parsedFrom?.[1] || "ElooGo").trim(), email: (parsedFrom?.[2] || from).trim() },
    ...(replyTo ? { replyTo: { email: replyTo } } : {}),
    idempotencyKey: headers.get("Idempotency-Key") || "eloogo-otp-" + crypto.randomUUID(),
  });
  return new Response(result.ok ? JSON.stringify({ id: result.id }) : JSON.stringify({ error: result.error }), {
    status: result.ok ? 200 : (result.status || 503),
    headers: { "content-type": "application/json" },
  });
}


async function sha(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

function otpEmail(code: string, name: string) {
  const digits = code.split("").map((d) => `<td style="width:56px;height:64px;border:1px solid #e5e5e5;border-radius:14px;background:#fafafa;font:700 30px/64px 'Helvetica Neue',Arial,sans-serif;color:#0a0a0a;text-align:center">${d}</td><td style="width:10px"></td>`).join("");
  return `<!doctype html><html><body style="margin:0;background:#ffffff;padding:32px 12px;font-family:'Helvetica Neue',Arial,sans-serif;color:#0a0a0a">
<table role="presentation" width="100%"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:520px;border:1px solid #eeeeee;border-radius:24px;overflow:hidden">
<tr><td style="background:#0a0a0a;padding:28px 32px"><span style="font-size:22px;font-weight:800;color:#ffffff;letter-spacing:-.5px">Eloo<span style="color:#ec4899">Go</span></span></td></tr>
<tr><td style="padding:36px 32px 8px">
<p style="margin:0 0 8px;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#ec4899;font-weight:700">Vérification</p>
<h1 style="margin:0 0 12px;font-size:26px;line-height:1.2">Votre code de confirmation</h1>
<p style="margin:0 0 28px;font-size:15px;line-height:1.6;color:#555">Bonjour ${name || ""}, saisissez ce code sur ElooGo pour sécuriser votre compte.</p>
<table role="presentation" align="center"><tr>${digits}</tr></table>
<p style="margin:28px 0 0;font-size:13px;color:#777;text-align:center">Ce code expire dans <b>10 minutes</b>. Ne le partagez avec personne.</p>
</td></tr>
<tr><td style="padding:28px 32px"><div style="border-top:1px solid #eeeeee;padding-top:20px;font-size:12px;line-height:1.6;color:#999">Vous n'êtes pas à l'origine de cette demande ? Ignorez simplement cet email, aucune modification ne sera effectuée.<br>ElooGo — l'espace numérique de votre entreprise · <a href="https://eloogo.app" style="color:#999">eloogo.app</a></div></td></tr>
</table></td></tr></table></body></html>`;
}

const startSchema = z.object({ email: z.string().trim().toLowerCase().email().max(200), password: z.string().min(8).max(200), name: z.string().trim().min(1).max(80) });

export const startSignup = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => startSchema.parse(d))
  .handler(async ({ data }) => {
    const key = (process.env["BREVO_API_KEY"] || process.env["POSTMARK_SERVER_TOKEN"]);
    if (!key) return { ok: false as const, reason: "not_configured" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: prev } = await supabaseAdmin.from("email_otps").select("sent_count, updated_at").eq("email", data.email).maybeSingle();
    if (prev && prev.sent_count >= 5 && Date.now() - new Date(prev.updated_at).getTime() < 3600_000) return { ok: false as const, reason: "rate_limited" };
    if (prev && Date.now() - new Date(prev.updated_at).getTime() < 30_000) return { ok: false as const, reason: "rate_limited" };

    // Creates the (unconfirmed) user without sending any email; fails for existing accounts.
    const { data: link, error } = await supabaseAdmin.auth.admin.generateLink({ type: "signup", email: data.email, password: data.password, options: { data: { full_name: data.name } } });
    const user = link?.user;
    if (error || !user || user.email_confirmed_at) return { ok: true as const }; // never reveal existing accounts

    const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 10000).padStart(4, "0");
    const hash = `${user.id}.${await sha(`${data.email}:${code}`)}`;
    await supabaseAdmin.from("email_otps").upsert({ email: data.email, code_hash: hash, attempts: 0, sent_count: (prev?.sent_count ?? 0) + 1, expires_at: new Date(Date.now() + 600_000).toISOString(), updated_at: new Date().toISOString() });
    const r = await sendOtpRequest("eloogo-email-gateway", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM(), to: [data.email], subject: `${code} est votre code ElooGo`, text: "Votre code de vérification ElooGo est " + code + ". Il expire dans 10 minutes.",
        html: otpEmail(code, data.name.replace(/[<>&"']/g, "")) }) });
    if (!r.ok) { console.error("resend otp", r.status, await r.text()); return { ok: false as const, reason: "provider_error" }; }
    return { ok: true as const };
  });

/**
 * Invitation-specific OTP: the invitation token binds the request to the invited email,
 * so team members never enter the general Supabase confirmation-link flow.
 */
export const startInvitationSignup = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    token: z.string().min(16).max(200),
    password: z.string().min(8).max(200),
    name: z.string().trim().min(1).max(80),
  }).parse(d))
  .handler(async ({ data }) => {
    const key = (process.env["BREVO_API_KEY"] || process.env["POSTMARK_SERVER_TOKEN"]);
    if (!key) return { ok: false as const, reason: "not_configured" as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: invite, error: inviteError } = await supabaseAdmin
      .rpc("get_invitation_by_token_hash", { p_token_hash: await sha(data.token) });
    if (inviteError || !invite || invite.accepted_at || new Date(invite.expires_at).getTime() <= Date.now()) {
      return { ok: false as const, reason: "invalid_invitation" as const };
    }
    const email = invite.email.toLowerCase().trim();
    const { data: prev } = await supabaseAdmin.from("email_otps")
      .select("sent_count, updated_at, code_hash")
      .eq("email", email).maybeSingle();
    if (prev && prev.sent_count >= 5 && Date.now() - new Date(prev.updated_at).getTime() < 3_600_000) {
      return { ok: false as const, reason: "rate_limited" as const };
    }
    if (prev && Date.now() - new Date(prev.updated_at).getTime() < 30_000) {
      return { ok: false as const, reason: "rate_limited" as const };
    }

    let userId = "";
    if (prev?.code_hash) {
      userId = String(prev.code_hash).split(".")[0] ?? "";
      if (!userId) return { ok: false as const, reason: "restart" as const };
      const { data: existing, error: lookupError } = await supabaseAdmin.auth.admin.getUserById(userId);
      if (lookupError || existing.user?.email?.toLowerCase() !== email) {
        console.error("invitation OTP user/email mismatch:", lookupError);
        return { ok: false as const, reason: "account_exists" as const };
      }
      // An invitation must never become a password-reset mechanism for an already-confirmed account.
      if (existing.user.email_confirmed_at) return { ok: false as const, reason: "account_exists" as const };
      const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
        password: data.password,
        user_metadata: { full_name: data.name, name: data.name },
      });
      if (updateError) {
        console.error("update invited user credentials:", updateError);
        return { ok: false as const, reason: "account_exists" as const };
      }
    } else {
      const { data: link, error } = await supabaseAdmin.auth.admin.generateLink({
        type: "signup",
        email,
        password: data.password,
        options: { data: { full_name: data.name, name: data.name } },
      });
      if (error || !link?.user || link.user.email_confirmed_at) {
        if (error) console.warn("invitation signup requires existing account login:", error.message);
        return { ok: false as const, reason: "account_exists" as const };
      }
      userId = link.user.id;
    }

    const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 10000).padStart(4, "0");
    const hash = `${userId}.${await sha(`${email}:${code}`)}`;
    const { error: saveError } = await supabaseAdmin.from("email_otps").upsert({
      email, code_hash: hash, attempts: 0,
      sent_count: (prev?.sent_count ?? 0) + 1,
      expires_at: new Date(Date.now() + 600_000).toISOString(),
      updated_at: new Date().toISOString(),
    });
    if (saveError) {
      console.error("save invitation OTP:", saveError);
      return { ok: false as const, reason: "provider_error" as const };
    }
    const safeName = data.name.replace(/[<>&"']/g, "");
    const response = await sendOtpRequest("eloogo-email-gateway", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM(), to: [email], subject: `${code} est votre code ElooGo`,
        text: "Votre code de vérification ElooGo est " + code + ". Il expire dans 10 minutes.",
        html: otpEmail(code, safeName),
      }),
    });
    if (!response.ok) {
      console.error("resend invitation OTP", response.status, await response.text());
      await supabaseAdmin.from("email_otps").update({ updated_at: new Date(Date.now() - 31_000).toISOString() }).eq("email", email);
      return { ok: false as const, reason: "provider_error" as const };
    }
    return { ok: true as const };
  });

export const resendInvitationSignupCode = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ token: z.string().min(16).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const key = (process.env["BREVO_API_KEY"] || process.env["POSTMARK_SERVER_TOKEN"]);
    if (!key) return { ok: false as const, reason: "not_configured" as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: invite } = await supabaseAdmin.rpc("get_invitation_by_token_hash", { p_token_hash: await sha(data.token) });
    if (!invite || invite.accepted_at || new Date(invite.expires_at).getTime() <= Date.now()) {
      return { ok: false as const, reason: "invalid_invitation" as const };
    }
    const email = invite.email.toLowerCase().trim();
    const { data: row } = await supabaseAdmin.from("email_otps")
      .select("code_hash, sent_count, updated_at").eq("email", email).maybeSingle();
    if (!row?.code_hash) return { ok: false as const, reason: "restart" as const };
    if (row.sent_count >= 5 && Date.now() - new Date(row.updated_at).getTime() < 3_600_000) {
      return { ok: false as const, reason: "rate_limited" as const };
    }
    if (Date.now() - new Date(row.updated_at).getTime() < 30_000) {
      return { ok: false as const, reason: "rate_limited" as const };
    }
    const userId = String(row.code_hash).split(".")[0] ?? "";
    if (!userId) return { ok: false as const, reason: "restart" as const };
    const { data: existing, error: lookupError } = await supabaseAdmin.auth.admin.getUserById(userId);
    if (lookupError || existing.user?.email?.toLowerCase() !== email) {
      console.error("invitation OTP resend user/email mismatch:", lookupError);
      return { ok: false as const, reason: "restart" as const };
    }
    if (existing.user.email_confirmed_at) return { ok: false as const, reason: "account_exists" as const };
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 10000).padStart(4, "0");
    const { error: saveError } = await supabaseAdmin.from("email_otps").update({
      code_hash: `${userId}.${await sha(`${email}:${code}`)}`,
      attempts: 0, sent_count: row.sent_count + 1,
      expires_at: new Date(Date.now() + 600_000).toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("email", email);
    if (saveError) return { ok: false as const, reason: "provider_error" as const };
    const response = await sendOtpRequest("eloogo-email-gateway", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM(), to: [email], subject: `${code} est votre code ElooGo`, text: "Votre code de vérification ElooGo est " + code + ". Il expire dans 10 minutes.",
        html: otpEmail(code, "") }),
    });
    if (!response.ok) {
      console.error("resend invitation OTP retry", response.status, await response.text());
      await supabaseAdmin.from("email_otps").update({ updated_at: new Date(Date.now() - 31_000).toISOString() }).eq("email", email);
      return { ok: false as const, reason: "provider_error" as const };
    }
    return { ok: true as const };
  });

export const verifySignup = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ email: z.string().trim().toLowerCase().email(), code: z.string().regex(/^\d{4}$/) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin.from("email_otps").select("*").eq("email", data.email).maybeSingle();
    if (!row || new Date(row.expires_at).getTime() < Date.now()) return { ok: false as const, reason: "expired" };
    if (row.attempts >= 5) return { ok: false as const, reason: "too_many" };
    const [uid, h] = String(row.code_hash).split(".");
    if (h !== (await sha(`${data.email}:${data.code}`))) {
      await supabaseAdmin.from("email_otps").update({ attempts: row.attempts + 1 }).eq("email", data.email);
      return { ok: false as const, reason: "invalid", left: 4 - row.attempts };
    }
    const { error } = await supabaseAdmin.auth.admin.updateUserById(uid!, { email_confirm: true });
    if (error) return { ok: false as const, reason: "failed" };
    await supabaseAdmin.from("email_otps").delete().eq("email", data.email);
    return { ok: true as const };
  });


// Platform staff invitation: isolated from company invitations and using the same Resend OTP verification.
export const getPlatformStaffInvitation = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ token: z.string().min(32).max(128) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const tokenHash = await sha(data.token);
    const { data: invite, error } = await supabaseAdmin.from("platform_staff_invitations")
      .select("email, display_name, departments, email_title, expires_at, accepted_at")
      .eq("token_hash", tokenHash).maybeSingle();
    if (error || !invite || invite.accepted_at || new Date(invite.expires_at).getTime() <= Date.now())
      return { valid: false as const };
    return { valid: true as const, email: invite.email, displayName: invite.display_name, departments: invite.departments, professionalTitle: invite.email_title ?? null };
  });

export const startPlatformStaffInvitationSignup = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ token: z.string().min(32).max(128), password: z.string().min(8).max(200), name: z.string().trim().min(1).max(80) }).parse(d))
  .handler(async ({ data }) => {
    const key = (process.env["BREVO_API_KEY"] || process.env["POSTMARK_SERVER_TOKEN"]);
    if (!key) return { ok: false as const, reason: "not_configured" as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const tokenHash = await sha(data.token);
    const { data: invite } = await supabaseAdmin.from("platform_staff_invitations").select("email,display_name,expires_at,accepted_at").eq("token_hash", tokenHash).maybeSingle();
    if (!invite || invite.accepted_at || new Date(invite.expires_at).getTime() <= Date.now()) return { ok: false as const, reason: "invalid_invitation" as const };
    const email = invite.email.toLowerCase();
    const { data: prev } = await supabaseAdmin.from("email_otps").select("sent_count,updated_at,code_hash").eq("email", email).maybeSingle();
    if (prev && prev.sent_count >= 5 && Date.now() - new Date(prev.updated_at).getTime() < 3600000) return { ok: false as const, reason: "rate_limited" as const };
    if (prev && Date.now() - new Date(prev.updated_at).getTime() < 30000) return { ok: false as const, reason: "rate_limited" as const };
    let userId = "";
    if (prev?.code_hash) {
      const previousUserId = String(prev.code_hash).split(".")[0] ?? "";
      const { data: existing, error: lookupError } = previousUserId
        ? await supabaseAdmin.auth.admin.getUserById(previousUserId)
        : { data: { user: null }, error: new Error("missing_user_id") };
      if (!lookupError && existing.user?.email?.toLowerCase() === email && !existing.user.email_confirmed_at) {
        userId = existing.user.id;
        const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
          password: data.password, user_metadata: { full_name: data.name, name: data.name },
        });
        if (updateError) return { ok: false as const, reason: "provider_error" as const };
      } else if (!lookupError && existing.user?.email?.toLowerCase() === email && existing.user.email_confirmed_at) {
        return { ok: false as const, reason: "account_exists" as const };
      }
    }
    if (!userId) {
      const { data: link, error } = await supabaseAdmin.auth.admin.generateLink({
        type: "signup", email, password: data.password, options: { data: { full_name: data.name, name: data.name } },
      });
      if (error || !link?.user || link.user.email_confirmed_at) return { ok: false as const, reason: "account_exists" as const };
      userId = link.user.id;
    }
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 10000).padStart(4, "0");
    const codeHash = `${userId}.${await sha(`${email}:${code}`)}`;
    const { error: saveError } = await supabaseAdmin.from("email_otps").upsert({ email, code_hash: codeHash, attempts: 0, sent_count: (prev?.sent_count ?? 0) + 1, expires_at: new Date(Date.now()+600000).toISOString(), updated_at: new Date().toISOString() });
    if (saveError) return { ok: false as const, reason: "provider_error" as const };
    const safe = data.name.replace(/[<>&"']/g, "");
    const response = await sendOtpRequest("eloogo-email-gateway", { method:"POST", headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json"}, body:JSON.stringify({from:FROM(),to:[email],subject:`${code} est votre code ElooGo`,text: "Votre code de vérification ElooGo est " + code + ". Il expire dans 10 minutes.",
        html: otpEmail(code,safe)}) });
    if (!response.ok) { console.error("staff invitation OTP email failed",response.status,await response.text()); return {ok:false as const,reason:"provider_error" as const}; }
    return { ok: true as const };
  });

export const resendPlatformStaffInvitationSignupCode = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ token: z.string().min(32).max(128) }).parse(d))
  .handler(async ({ data }) => {
    const key = (process.env["BREVO_API_KEY"] || process.env["POSTMARK_SERVER_TOKEN"]);
    if (!key) return { ok: false as const, reason: "not_configured" as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const tokenHash = await sha(data.token);
    const { data: invite } = await supabaseAdmin.from("platform_staff_invitations")
      .select("email,display_name,expires_at,accepted_at").eq("token_hash", tokenHash).maybeSingle();
    if (!invite || invite.accepted_at || new Date(invite.expires_at).getTime() <= Date.now())
      return { ok: false as const, reason: "invalid_invitation" as const };
    const email = invite.email.toLowerCase();
    const { data: row } = await supabaseAdmin.from("email_otps")
      .select("code_hash,sent_count,updated_at").eq("email", email).maybeSingle();
    if (!row?.code_hash) return { ok: false as const, reason: "restart" as const };
    if (row.sent_count >= 5 && Date.now() - new Date(row.updated_at).getTime() < 3600000)
      return { ok: false as const, reason: "rate_limited" as const };
    if (Date.now() - new Date(row.updated_at).getTime() < 30000)
      return { ok: false as const, reason: "rate_limited" as const };
    const userId = String(row.code_hash).split(".")[0] ?? "";
    if (!userId) return { ok: false as const, reason: "restart" as const };
    const { data: existing, error: lookupError } = await supabaseAdmin.auth.admin.getUserById(userId);
    if (lookupError || existing.user?.email?.toLowerCase() !== email || existing.user.email_confirmed_at)
      return { ok: false as const, reason: "restart" as const };
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 10000).padStart(4, "0");
    const { error: saveError } = await supabaseAdmin.from("email_otps").update({
      code_hash: userId + "." + await sha(email + ":" + code), attempts: 0,
      sent_count: row.sent_count + 1, expires_at: new Date(Date.now() + 600000).toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("email", email);
    if (saveError) return { ok: false as const, reason: "provider_error" as const };
    const response = await sendOtpRequest("eloogo-email-gateway", {
      method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM(), to: [email], subject: code + " est votre code ElooGo",
        text: "Votre code de vérification ElooGo est " + code + ". Il expire dans 10 minutes.",
        html: otpEmail(code, invite.display_name ?? "") }),
    });
    if (!response.ok) {
      console.error("resend platform staff OTP failed", response.status, await response.text());
      await supabaseAdmin.from("email_otps").update({ updated_at: new Date(Date.now() - 31000).toISOString() }).eq("email", email);
      return { ok: false as const, reason: "provider_error" as const };
    }
    return { ok: true as const };
  });

/** OTP-only password recovery for existing invited team members. */
export const startInvitationPasswordReset = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ token: z.string().min(16).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const key = (process.env["BREVO_API_KEY"] || process.env["POSTMARK_SERVER_TOKEN"]);
    if (!key) return { ok: false as const, reason: "not_configured" as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: invite, error: inviteError } = await supabaseAdmin.rpc("get_invitation_by_token_hash", { p_token_hash: await sha(data.token) });
    if (inviteError || !invite || invite.accepted_at || new Date(invite.expires_at).getTime() <= Date.now()) return { ok: false as const, reason: "invalid_invitation" as const };
    const email = invite.email.toLowerCase().trim();
    const { data: prev } = await supabaseAdmin.from("email_otps").select("sent_count, updated_at").eq("email", email).maybeSingle();
    if (prev && prev.sent_count >= 5 && Date.now() - new Date(prev.updated_at).getTime() < 3600000) return { ok: false as const, reason: "rate_limited" as const };
    if (prev && Date.now() - new Date(prev.updated_at).getTime() < 30000) return { ok: false as const, reason: "rate_limited" as const };
    // Find the confirmed account through the Admin user list. No recovery link or
    // Supabase Auth recovery token is generated at any point in this OTP flow.
    const { data: usersPage, error: lookupError } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (lookupError) {
      console.error("list users for invitation OTP reset:", lookupError);
      return { ok: false as const, reason: "provider_error" as const };
    }
    const account = usersPage.users.find((user) => user.email?.toLowerCase().trim() === email && !!user.email_confirmed_at);
    if (!account) return { ok: false as const, reason: "account_not_found" as const };
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 10000).padStart(4, "0");
    const { error: saveError } = await supabaseAdmin.from("email_otps").upsert({ email, code_hash: account.id + "." + await sha(email + ":" + code), attempts: 0, sent_count: (prev?.sent_count ?? 0) + 1, expires_at: new Date(Date.now() + 600000).toISOString(), updated_at: new Date().toISOString() });
    if (saveError) { console.error("save invitation password reset OTP:", saveError); return { ok: false as const, reason: "provider_error" as const }; }
    const response = await sendOtpRequest("eloogo-email-gateway", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ from: FROM(), to: [email], subject: code + " est votre code de réinitialisation ElooGo", text: "Votre code de vérification ElooGo est " + code + ". Il expire dans 10 minutes.",
        html: otpEmail(code, "") }) });
    if (!response.ok) { console.error("invitation password reset OTP email failed", response.status, await response.text()); await supabaseAdmin.from("email_otps").delete().eq("email", email); return { ok: false as const, reason: "provider_error" as const }; }
    return { ok: true as const };
  });

export const completeInvitationPasswordReset = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ token: z.string().min(16).max(200), code: z.string().regex(/^\d{4}$/), password: z.string().min(8).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: invite, error: inviteError } = await supabaseAdmin.rpc("get_invitation_by_token_hash", { p_token_hash: await sha(data.token) });
    if (inviteError || !invite || invite.accepted_at || new Date(invite.expires_at).getTime() <= Date.now()) return { ok: false as const, reason: "invalid_invitation" as const };
    const email = invite.email.toLowerCase().trim();
    const { data: row, error: rowError } = await supabaseAdmin.from("email_otps").select("code_hash, attempts, expires_at").eq("email", email).maybeSingle();
    if (rowError || !row || new Date(row.expires_at).getTime() < Date.now()) return { ok: false as const, reason: "expired" as const };
    if (row.attempts >= 5) return { ok: false as const, reason: "too_many" as const };
    const parts = String(row.code_hash).split("."); const userId = parts[0]; const storedHash = parts[1];
    if (!userId || storedHash !== await sha(email + ":" + data.code)) { await supabaseAdmin.from("email_otps").update({ attempts: row.attempts + 1 }).eq("email", email); return { ok: false as const, reason: "invalid" as const, left: Math.max(0, 4 - row.attempts) }; }
    const { data: userResult, error: userError } = await supabaseAdmin.auth.admin.getUserById(userId);
    if (userError || userResult.user?.email?.toLowerCase() !== email || !userResult.user.email_confirmed_at) return { ok: false as const, reason: "account_not_found" as const };
    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(userId, { password: data.password });
    if (updateError) { console.error("update invited member password after OTP:", updateError); return { ok: false as const, reason: "provider_error" as const }; }
    await supabaseAdmin.from("email_otps").delete().eq("email", email);
    return { ok: true as const };
  });


/**
 * Global password recovery: email OTP only. A namespaced challenge key keeps
 * password-reset codes isolated from signup and invitation verification codes.
 */
const resetOtpKey = (email: string) => "password-reset:" + email.trim().toLowerCase();

export const startPasswordReset = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ email: z.string().trim().toLowerCase().email().max(200) }).parse(d))
  .handler(async ({ data }) => {
    const key = (process.env["BREVO_API_KEY"] || process.env["POSTMARK_SERVER_TOKEN"]);
    if (!key) return { ok: false as const, reason: "not_configured" as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const challengeEmail = resetOtpKey(data.email);
    const { data: prev, error: prevError } = await supabaseAdmin.from("email_otps")
      .select("sent_count, updated_at").eq("email", challengeEmail).maybeSingle();
    if (prevError) { console.error("read password reset throttle:", prevError); return { ok: false as const, reason: "provider_error" as const }; }
    if (prev && prev.sent_count >= 5 && Date.now() - new Date(prev.updated_at).getTime() < 3600000)
      return { ok: false as const, reason: "rate_limited" as const };
    if (prev && Date.now() - new Date(prev.updated_at).getTime() < 30000)
      return { ok: false as const, reason: "rate_limited" as const };

    let account: { id: string; email?: string; email_confirmed_at?: string | null } | undefined;
    for (let page = 1; page <= 20; page++) {
      const { data: users, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) { console.error("find account for password reset:", error); return { ok: false as const, reason: "provider_error" as const }; }
      account = users.users.find((u) => u.email?.toLowerCase().trim() === data.email && !!u.email_confirmed_at);
      if (account || users.users.length < 1000) break;
    }
    // Do not reveal whether the address exists. An unknown address gets the same
    // success response and no message is sent.
    if (!account) return { ok: true as const };
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 10000).padStart(4, "0");
    const { error: saveError } = await supabaseAdmin.from("email_otps").upsert({
      email: challengeEmail, code_hash: account.id + "." + await sha(data.email + ":" + code),
      attempts: 0, sent_count: (prev?.sent_count ?? 0) + 1,
      expires_at: new Date(Date.now() + 600000).toISOString(), updated_at: new Date().toISOString(),
    });
    if (saveError) { console.error("save password reset OTP:", saveError); return { ok: false as const, reason: "provider_error" as const }; }
    const response = await sendOtpRequest("eloogo-email-gateway", {
      method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM(), to: [data.email], subject: code + " est votre code de réinitialisation ElooGo", text: "Votre code de vérification ElooGo est " + code + ". Il expire dans 10 minutes.",
        html: otpEmail(code, "") }),
    });
    if (!response.ok) {
      console.error("send password reset OTP:", response.status, await response.text());
      await supabaseAdmin.from("email_otps").delete().eq("email", challengeEmail);
      return { ok: false as const, reason: "provider_error" as const };
    }
    return { ok: true as const };
  });

export const completePasswordReset = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    email: z.string().trim().toLowerCase().email().max(200),
    code: z.string().regex(/^\d{4}$/),
    password: z.string().min(8).max(200),
  }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const challengeEmail = resetOtpKey(data.email);
    const { data: row, error: rowError } = await supabaseAdmin.from("email_otps")
      .select("code_hash, attempts, expires_at").eq("email", challengeEmail).maybeSingle();
    if (rowError || !row || new Date(row.expires_at).getTime() < Date.now())
      return { ok: false as const, reason: "expired" as const };
    if (row.attempts >= 5) return { ok: false as const, reason: "too_many" as const };
    const [userId, storedHash] = String(row.code_hash).split(".");
    if (!userId || storedHash !== await sha(data.email + ":" + data.code)) {
      await supabaseAdmin.from("email_otps").update({ attempts: row.attempts + 1 }).eq("email", challengeEmail);
      return { ok: false as const, reason: "invalid" as const, left: Math.max(0, 4 - row.attempts) };
    }
    const { data: userResult, error: userError } = await supabaseAdmin.auth.admin.getUserById(userId);
    if (userError || userResult.user?.email?.toLowerCase().trim() !== data.email || !userResult.user.email_confirmed_at)
      return { ok: false as const, reason: "expired" as const };
    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(userId, { password: data.password });
    if (updateError) { console.error("update password after OTP:", updateError); return { ok: false as const, reason: "provider_error" as const }; }
    await supabaseAdmin.from("email_otps").delete().eq("email", challengeEmail);
    return { ok: true as const };
  });


/** Facebook OAuth users whose provider omits email must prove control of an address before entering ElooGo. */
const socialEmailChallengeKey = (userId: string) => "social-email:" + userId;

export const startSocialEmailOtp = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    accessToken: z.string().min(20).max(4096),
    email: z.string().trim().toLowerCase().email().max(200),
  }).parse(d))
  .handler(async ({ data }) => {
    const key = (process.env["BREVO_API_KEY"] || process.env["POSTMARK_SERVER_TOKEN"]);
    if (!key) return { ok: false as const, reason: "not_configured" as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(data.accessToken);
    const user = authData.user;
    if (authError || !user || user.email) return { ok: false as const, reason: "unauthorized" as const };

    // Never let a social account claim an address already owned by another account.
    for (let page = 1; page <= 20; page++) {
      const { data: users, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) return { ok: false as const, reason: "provider_error" as const };
      const owner = users.users.find((candidate) => candidate.email?.toLowerCase().trim() === data.email);
      if (owner && owner.id !== user.id) return { ok: false as const, reason: "email_in_use" as const };
      if (owner || users.users.length < 1000) break;
    }

    const challengeKey = socialEmailChallengeKey(user.id);
    const { data: previous, error: readError } = await supabaseAdmin.from("email_otps")
      .select("sent_count, updated_at").eq("email", challengeKey).maybeSingle();
    if (readError) return { ok: false as const, reason: "provider_error" as const };
    if (previous && previous.sent_count >= 5 && Date.now() - new Date(previous.updated_at).getTime() < 3600000)
      return { ok: false as const, reason: "rate_limited" as const };
    if (previous && Date.now() - new Date(previous.updated_at).getTime() < 30000)
      return { ok: false as const, reason: "rate_limited" as const };

    const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 10000).padStart(4, "0");
    const { error: saveError } = await supabaseAdmin.from("email_otps").upsert({
      email: challengeKey,
      code_hash: user.id + "." + await sha(user.id + ":" + data.email + ":" + code),
      attempts: 0,
      sent_count: (previous?.sent_count ?? 0) + 1,
      expires_at: new Date(Date.now() + 600000).toISOString(),
      updated_at: new Date().toISOString(),
    });
    if (saveError) return { ok: false as const, reason: "provider_error" as const };

    const response = await sendOtpRequest("eloogo-email-gateway", {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM(), to: [data.email], subject: code + " est votre code de vérification ElooGo",
        text: "Votre code de vérification ElooGo est " + code + ". Il expire dans 10 minutes.",
        html: otpEmail(code, String(user.user_metadata?.["full_name"] ?? user.user_metadata?.["name"] ?? "").replace(/[<>&"']/g, "")),
      }),
    });
    if (!response.ok) {
      console.error("send Facebook account email OTP:", response.status, await response.text());
      await supabaseAdmin.from("email_otps").delete().eq("email", challengeKey);
      return { ok: false as const, reason: "provider_error" as const };
    }
    return { ok: true as const };
  });

export const completeSocialEmailOtp = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    accessToken: z.string().min(20).max(4096),
    email: z.string().trim().toLowerCase().email().max(200),
    code: z.string().length(4).refine((value) => [...value].every((digit) => digit >= "0" && digit <= "9")),
  }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(data.accessToken);
    const user = authData.user;
    if (authError || !user || user.email) return { ok: false as const, reason: "unauthorized" as const };

    const challengeKey = socialEmailChallengeKey(user.id);
    const { data: row, error: rowError } = await supabaseAdmin.from("email_otps")
      .select("code_hash, attempts, expires_at").eq("email", challengeKey).maybeSingle();
    if (rowError || !row || new Date(row.expires_at).getTime() < Date.now())
      return { ok: false as const, reason: "expired" as const };
    if (row.attempts >= 5) return { ok: false as const, reason: "too_many" as const };

    const [storedUserId, storedHash] = String(row.code_hash).split(".");
    const expectedHash = await sha(user.id + ":" + data.email + ":" + data.code);
    if (storedUserId !== user.id || storedHash !== expectedHash) {
      await supabaseAdmin.from("email_otps").update({ attempts: row.attempts + 1 }).eq("email", challengeKey);
      return { ok: false as const, reason: "invalid" as const, left: Math.max(0, 4 - row.attempts) };
    }

    // Recheck uniqueness immediately before the privileged email assignment.
    for (let page = 1; page <= 20; page++) {
      const { data: users, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) return { ok: false as const, reason: "provider_error" as const };
      const owner = users.users.find((candidate) => candidate.email?.toLowerCase().trim() === data.email);
      if (owner && owner.id !== user.id) return { ok: false as const, reason: "email_in_use" as const };
      if (owner || users.users.length < 1000) break;
    }

    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(user.id, {
      email: data.email,
      email_confirm: true,
    });
    if (updateError) {
      console.error("attach verified email to social account:", updateError);
      return { ok: false as const, reason: "provider_error" as const };
    }
    await supabaseAdmin.from("email_otps").delete().eq("email", challengeKey);
    return { ok: true as const };
  });

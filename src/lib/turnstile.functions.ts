import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";

const captchaInput = z.object({
  token: z.string().min(1).max(2048),
  action: z.enum(["login", "signup", "forgot_password", "contact", "review", "checkout", "reservation", "public_request"]),
});

export const verifyTurnstile = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => captchaInput.parse(input))
  .handler(async ({ data }) => {
    const { verifyTurnstileToken } = await import("@/lib/turnstile.server");
    await verifyTurnstileToken(data.token, data.action);
    return { ok: true as const };
  });

const deviceInput = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(1).max(200),
  deviceId: z.string().uuid(),
  deviceLabel: z.string().trim().min(1).max(120),
  userAgent: z.string().max(500).optional().default(""),
  token: z.string().min(1).max(2048),
  code: z.string().regex(/^\d{6}$/).optional(),
});

async function digestDeviceCode(userId: string, deviceId: string, code: string) {
  const keyMaterial = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!keyMaterial) throw new Error("device_verification_unavailable");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(keyMaterial),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key,
    new TextEncoder().encode(userId + ":" + deviceId + ":" + code));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeText(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

async function sendDeviceCode(email: string, label: string, code: string) {
  const apiKey = process.env["RESEND_API_KEY"];
  if (!apiKey) throw new Error("device_email_unavailable");
  const from = process.env["EMAIL_FROM_NOREPLY"] ?? "ElooGo <no-reply@eloogo.app>";
  const html = '<!doctype html><html lang="fr"><body style="margin:0;background:#f6f7fb;padding:32px;font-family:Arial,sans-serif;color:#111827">' +
    '<main style="max-width:520px;margin:auto;background:#fff;border:1px solid #e5e7eb;border-radius:20px;padding:32px">' +
    '<p style="font-weight:800;font-size:22px">Eloo<span style="color:#ec4899">Go</span></p>' +
    '<h1 style="font-size:23px">Confirmez ce nouvel appareil</h1>' +
    '<p>Une tentative de connexion à votre compte ElooGo a été effectuée depuis <b>' + safeText(label) + '</b>.</p>' +
    '<p>Si c’est vous, saisissez ce code à 6 chiffres dans ElooGo :</p>' +
    '<p style="font-size:34px;font-weight:800;letter-spacing:8px;background:#f3f4f6;border-radius:12px;padding:18px;text-align:center">' + code + '</p>' +
    '<p>Ce code expire dans 10 minutes et ne peut être utilisé qu’une fois. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message et changez votre mot de passe.</p>' +
    '<p style="font-size:12px;color:#6b7280">ElooGo — alerte de sécurité</p></main></body></html>';
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [email], subject: "ElooGo — Confirmation d’un nouvel appareil", html }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("device_email_unavailable");
}

export const authenticateDevice = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => deviceInput.parse(input))
  .handler(async ({ data }) => {
    const { verifyTurnstileToken } = await import("@/lib/turnstile.server");
    await verifyTurnstileToken(data.token, "login");
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) throw new Error("auth_unavailable");

    const authClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data: auth, error: authError } = await authClient.auth.signInWithPassword({
      email: data.email, password: data.password,
    });
    if (authError || !auth.session || !auth.user) return { status: "invalid_credentials" as const };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = supabaseAdmin as any;
    const userId = auth.user.id;
    const { data: trusted, error: trustedError } = await admin.from("user_devices")
      .select("id").eq("user_id", userId).eq("session_id", data.deviceId).maybeSingle();
    if (trustedError) throw new Error("device_verification_unavailable");

    if (trusted) {
      const { error } = await admin.from("user_devices").update({
        last_seen_at: new Date().toISOString(), label: data.deviceLabel, user_agent: data.userAgent,
      }).eq("user_id", userId).eq("session_id", data.deviceId);
      if (error) throw new Error("device_verification_unavailable");
      return { status: "authenticated" as const, session: { access_token: auth.session.access_token, refresh_token: auth.session.refresh_token } };
    }

    if (!data.code) {
      const { data: previous } = await admin.from("device_login_challenges")
        .select("created_at").eq("user_id", userId).eq("device_id", data.deviceId).maybeSingle();
      if (previous && Date.now() - new Date(previous.created_at).getTime() < 30_000) {
        return { status: "challenge_pending" as const, retryAfterSeconds: 30 };
      }
      const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, "0");
      const codeHash = await digestDeviceCode(userId, data.deviceId, code);
      const { error } = await admin.from("device_login_challenges").upsert({
        user_id: userId, device_id: data.deviceId, code_hash: codeHash,
        attempts: 0, expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
        created_at: new Date().toISOString(),
      }, { onConflict: "user_id,device_id" });
      if (error) throw new Error("device_verification_unavailable");
      try { await sendDeviceCode(data.email, data.deviceLabel, code); }
      catch { await admin.from("device_login_challenges").delete().eq("user_id", userId).eq("device_id", data.deviceId); throw new Error("device_email_unavailable"); }
      return { status: "challenge_sent" as const };
    }

    const { data: challenge, error: challengeError } = await admin.from("device_login_challenges")
      .select("code_hash,attempts,expires_at").eq("user_id", userId).eq("device_id", data.deviceId).maybeSingle();
    if (challengeError || !challenge || new Date(challenge.expires_at).getTime() <= Date.now() || challenge.attempts >= 5) {
      return { status: "challenge_invalid" as const };
    }
    const submittedHash = await digestDeviceCode(userId, data.deviceId, data.code);
    if (submittedHash !== challenge.code_hash) {
      await admin.from("device_login_challenges").update({ attempts: challenge.attempts + 1 })
        .eq("user_id", userId).eq("device_id", data.deviceId);
      return { status: "challenge_invalid" as const };
    }

    const now = new Date().toISOString();
    const { error: trustError } = await admin.from("user_devices").upsert({
      user_id: userId, session_id: data.deviceId, label: data.deviceLabel,
      user_agent: data.userAgent, last_seen_at: now,
    }, { onConflict: "user_id,session_id" });
    if (trustError) throw new Error("device_verification_unavailable");
    await admin.from("device_login_challenges").delete().eq("user_id", userId).eq("device_id", data.deviceId);
    return { status: "authenticated" as const, session: { access_token: auth.session.access_token, refresh_token: auth.session.refresh_token } };
  });

const oauthDeviceInput = z.object({
  accessToken: z.string().min(20).max(4096),
  deviceId: z.string().uuid(),
  deviceLabel: z.string().trim().min(1).max(120),
  userAgent: z.string().max(500).optional().default(""),
});

export const requestOAuthDeviceApproval = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => oauthDeviceInput.parse(input))
  .handler(async ({ data }) => {
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) throw new Error("auth_unavailable");
    const authClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: verified, error: authError } = await authClient.auth.getUser(data.accessToken);
    if (authError || !verified.user?.email) throw new Error("oauth_session_invalid");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = supabaseAdmin as any;
    const userId = verified.user.id;
    const { data: trusted, error } = await admin.from("user_devices").select("id")
      .eq("user_id", userId).eq("session_id", data.deviceId).maybeSingle();
    if (error) throw new Error("device_verification_unavailable");
    if (trusted) {
      const { error: updateError } = await admin.from("user_devices").update({
        last_seen_at: new Date().toISOString(), label: data.deviceLabel, user_agent: data.userAgent,
      }).eq("user_id", userId).eq("session_id", data.deviceId);
      if (updateError) throw new Error("device_verification_unavailable");
      return { status: "trusted" as const };
    }

    const { data: previous } = await admin.from("device_login_challenges")
      .select("created_at").eq("user_id", userId).eq("device_id", data.deviceId).maybeSingle();
    if (previous && Date.now() - new Date(previous.created_at).getTime() < 30_000) {
      return { status: "challenge_pending" as const };
    }
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, "0");
    const codeHash = await digestDeviceCode(userId, data.deviceId, code);
    const { error: saveError } = await admin.from("device_login_challenges").upsert({
      user_id: userId, device_id: data.deviceId, code_hash: codeHash,
      attempts: 0, expires_at: new Date(Date.now() + 10 * 60_000).toISOString(), created_at: new Date().toISOString(),
    }, { onConflict: "user_id,device_id" });
    if (saveError) throw new Error("device_verification_unavailable");
    try { await sendDeviceCode(verified.user.email, data.deviceLabel, code); }
    catch { await admin.from("device_login_challenges").delete().eq("user_id", userId).eq("device_id", data.deviceId); throw new Error("device_email_unavailable"); }
    return { status: "challenge_sent" as const, userId, email: verified.user.email };
  });

const completeOAuthDeviceInput = z.object({
  userId: z.string().uuid(),
  deviceId: z.string().uuid(),
  deviceLabel: z.string().trim().min(1).max(120),
  userAgent: z.string().max(500).optional().default(""),
  code: z.string().regex(/^\d{6}$/),
});

export const completeOAuthDeviceApproval = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => completeOAuthDeviceInput.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = supabaseAdmin as any;
    const { data: challenge, error } = await admin.from("device_login_challenges")
      .select("code_hash,attempts,expires_at").eq("user_id", data.userId).eq("device_id", data.deviceId).maybeSingle();
    if (error || !challenge || new Date(challenge.expires_at).getTime() <= Date.now() || challenge.attempts >= 5) {
      return { ok: false as const };
    }
    const submittedHash = await digestDeviceCode(data.userId, data.deviceId, data.code);
    if (submittedHash !== challenge.code_hash) {
      await admin.from("device_login_challenges").update({ attempts: challenge.attempts + 1 })
        .eq("user_id", data.userId).eq("device_id", data.deviceId);
      return { ok: false as const };
    }
    const { error: trustError } = await admin.from("user_devices").upsert({
      user_id: data.userId, session_id: data.deviceId, label: data.deviceLabel,
      user_agent: data.userAgent, last_seen_at: new Date().toISOString(),
    }, { onConflict: "user_id,session_id" });
    if (trustError) throw new Error("device_verification_unavailable");
    await admin.from("device_login_challenges").delete().eq("user_id", data.userId).eq("device_id", data.deviceId);
    return { ok: true as const };
  });

const registerAuthenticatedDeviceInput = z.object({
  accessToken: z.string().min(20).max(4096),
  label: z.string().trim().min(1).max(120),
  userAgent: z.string().max(500).optional().default(""),
});

/** Records the current authenticated session without granting the browser table write privileges. */
export const registerAuthenticatedDevice = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => registerAuthenticatedDeviceInput.parse(input))
  .handler(async ({ data }) => {
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) throw new Error("device_verification_unavailable");
    const authClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const { data: verified, error: authError } = await authClient.auth.getUser(data.accessToken);
    if (authError || !verified.user) throw new Error("device_verification_unavailable");
    let sessionId = "";
    try {
      const encoded = data.accessToken.split(".")[1];
      if (!encoded) throw new Error("missing claims");
      const claims = JSON.parse(atob(encoded.replace(/-/g, "+").replace(/_/g, "/"))) as { session_id?: unknown };
      if (typeof claims.session_id !== "string" || !claims.session_id) throw new Error("missing session id");
      sessionId = claims.session_id;
    } catch { throw new Error("device_verification_unavailable"); }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const admin = supabaseAdmin as any;
    const { error } = await admin.from("user_devices").upsert({
      user_id: verified.user.id, session_id: sessionId, label: data.label,
      user_agent: data.userAgent, last_seen_at: new Date().toISOString(),
    }, { onConflict: "user_id,session_id" });
    if (error) { console.error("registerAuthenticatedDevice:", error); throw new Error("device_verification_unavailable"); }
    return { ok: true as const };
  });

const contactInput = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  company: z.string().max(200).optional().default(""),
  phone: z.string().max(80).optional().default(""),
  topic: z.string().min(1).max(80),
  message: z.string().trim().min(10).max(5000),
  consent: z.boolean().optional(),
  token: z.string().min(1).max(2048),
});

export const submitContactWithCaptcha = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => contactInput.parse(input))
  .handler(async ({ data }) => {
    const { verifyTurnstileToken } = await import("@/lib/turnstile.server");
    await verifyTurnstileToken(data.token, "contact");
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) throw new Error("contact_unavailable");
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await client.rpc("submit_contact", {
      p_name: data.name, p_email: data.email, p_company: data.company, p_phone: data.phone, p_topic: data.topic, p_message: data.message,
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { sendEmail } from "@/lib/email-delivery.server";

async function sha(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
const challengeKey = (id: string) => "instagram-auth:" + id;

export const startInstagramAuthVerification = createServerFn({ method: "POST" })
  .inputValidator((value: unknown) => z.object({
    pendingId: z.string().uuid(),
    email: z.string().trim().toLowerCase().email().max(200),
    name: z.string().trim().max(80).optional(),
  }).parse(value))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: pending, error: pendingError } = await (supabaseAdmin as any).from("instagram_auth_pending")
      .select("id,instagram_user_id,username,expires_at").eq("id", data.pendingId).maybeSingle();
    if (pendingError || !pending || new Date(pending.expires_at).getTime() <= Date.now()) {
      return { ok: false as const, reason: "expired" as const };
    }

    const { data: linked, error: linkedError } = await (supabaseAdmin as any).from("instagram_auth_identities")
      .select("user_id").eq("instagram_user_id", pending.instagram_user_id).maybeSingle();
    if (linkedError) return { ok: false as const, reason: "unavailable" as const };
    if (linked) {
      const { data: userData, error: userError } = await supabaseAdmin.auth.admin.getUserById(linked.user_id);
      if (userError || !userData.user?.email) return { ok: false as const, reason: "email_required" as const };
      const { data: magic, error: magicError } = await supabaseAdmin.auth.admin.generateLink({
        type: "magiclink", email: userData.user.email,
      });
      const tokenHash = magic?.properties?.hashed_token;
      if (magicError || !tokenHash) return { ok: false as const, reason: "unavailable" as const };
      await supabaseAdmin.from("instagram_auth_pending").delete().eq("id", data.pendingId);
      return { ok: true as const, tokenHash };
    }

    const key = challengeKey(data.pendingId);
    const { data: previous, error: previousError } = await supabaseAdmin.from("email_otps")
      .select("sent_count,updated_at").eq("email", key).maybeSingle();
    if (previousError) return { ok: false as const, reason: "unavailable" as const };
    if (previous && previous.sent_count >= 5 && Date.now() - new Date(previous.updated_at).getTime() < 3600000)
      return { ok: false as const, reason: "rate_limited" as const };
    if (previous && Date.now() - new Date(previous.updated_at).getTime() < 30000)
      return { ok: false as const, reason: "rate_limited" as const };

    let userId = "";
    for (let page = 1; page <= 20; page++) {
      const { data: users, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) return { ok: false as const, reason: "unavailable" as const };
      const owner = users.users.find((user) => user.email?.toLowerCase().trim() === data.email);
      if (owner) { userId = owner.id; break; }
      if (users.users.length < 1000) break;
    }

    if (!userId) {
      const password = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
      const { data: created, error } = await supabaseAdmin.auth.admin.generateLink({
        type: "signup", email: data.email, password,
        options: { data: { full_name: data.name || pending.username || "Utilisateur Instagram", name: data.name || pending.username || "Utilisateur Instagram" } },
      });
      if (error || !created?.user) return { ok: false as const, reason: "email_in_use" as const };
      userId = created.user.id;
    }

    const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 10000).padStart(4, "0");
    const codeHash = userId + "." + await sha(data.pendingId + ":" + data.email + ":" + code);
    const { error: saveError } = await supabaseAdmin.from("email_otps").upsert({
      email: key, code_hash: codeHash, attempts: 0, sent_count: (previous?.sent_count ?? 0) + 1,
      expires_at: new Date(Date.now() + 600000).toISOString(), updated_at: new Date().toISOString(),
    });
    if (saveError) return { ok: false as const, reason: "unavailable" as const };

    const safeName = String(data.name || pending.username || "").replace(/[<>&"']/g, "");
    const configuredFrom = process.env["EMAIL_FROM_NOREPLY"] || "ElooGo <no-reply@eloogo.app>";
    const senderMatch = configuredFrom.match(/^(.*?)\s*<([^>]+)>$/);
    const sender = {
      name: (senderMatch?.[1] || "ElooGo").trim(),
      email: (senderMatch?.[2] || configuredFrom).trim(),
    };
    const response = await sendEmail({
      to: data.email, subject: code + " est votre code de vérification ElooGo",
      htmlContent: "<div style=\"font-family:Arial,sans-serif;color:#111;max-width:520px;margin:auto;padding:28px\"><h2>Confirmez votre compte ElooGo</h2><p>Bonjour " + safeName + ", utilisez ce code pour terminer votre connexion Instagram :</p><p style=\"font-size:32px;font-weight:700;letter-spacing:8px\">" + code + "</p><p>Ce code expire dans 10 minutes. Ne le partagez avec personne.</p><p>ElooGo</p></div>",
      textContent: "Votre code ElooGo est " + code + ". Il expire dans 10 minutes.",
      sender,
      idempotencyKey: "eloogo-instagram-auth-" + await sha(data.pendingId + ":" + data.email + ":" + code),
    });
    if (!response.ok) {
      await supabaseAdmin.from("email_otps").delete().eq("email", key);
      return { ok: false as const, reason: "email_delivery" as const };
    }
    return { ok: true as const };
  });

export const completeInstagramAuthVerification = createServerFn({ method: "POST" })
  .inputValidator((value: unknown) => z.object({
    pendingId: z.string().uuid(),
    email: z.string().trim().toLowerCase().email().max(200),
    code: z.string().regex(/^\d{4}$/),
  }).parse(value))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: pending, error: pendingError } = await supabaseAdmin.from("instagram_auth_pending")
      .select("id,instagram_user_id,username,expires_at").eq("id", data.pendingId).maybeSingle();
    if (pendingError || !pending || new Date(pending.expires_at).getTime() <= Date.now())
      return { ok: false as const, reason: "expired" as const };

    const key = challengeKey(data.pendingId);
    const { data: row, error: rowError } = await supabaseAdmin.from("email_otps")
      .select("code_hash,attempts,expires_at").eq("email", key).maybeSingle();
    if (rowError || !row || new Date(row.expires_at).getTime() <= Date.now())
      return { ok: false as const, reason: "expired" as const };
    if (row.attempts >= 5) return { ok: false as const, reason: "too_many" as const };
    const [userId, storedHash] = String(row.code_hash).split(".");
    const expected = await sha(data.pendingId + ":" + data.email + ":" + data.code);
    if (!userId || storedHash !== expected) {
      await supabaseAdmin.from("email_otps").update({ attempts: row.attempts + 1 }).eq("email", key);
      return { ok: false as const, reason: "invalid" as const, left: Math.max(0, 4 - row.attempts) };
    }

    const { data: existingLink, error: linkError } = await supabaseAdmin.from("instagram_auth_identities")
      .select("user_id").eq("instagram_user_id", pending.instagram_user_id).maybeSingle();
    if (linkError || (existingLink && existingLink.user_id !== userId))
      return { ok: false as const, reason: "identity_in_use" as const };

    const { data: account, error: accountError } = await supabaseAdmin.auth.admin.getUserById(userId);
    if (accountError || account.user?.email?.toLowerCase().trim() !== data.email)
      return { ok: false as const, reason: "account_mismatch" as const };
    if (!account.user.email_confirmed_at) {
      const { error: confirmError } = await supabaseAdmin.auth.admin.updateUserById(userId, { email_confirm: true });
      if (confirmError) return { ok: false as const, reason: "unavailable" as const };
    }

    const { error: saveError } = await supabaseAdmin.from("instagram_auth_identities").upsert({
      instagram_user_id: pending.instagram_user_id, user_id: userId,
      username: pending.username, updated_at: new Date().toISOString(),
    }, { onConflict: "instagram_user_id" });
    if (saveError) return { ok: false as const, reason: "unavailable" as const };

    const { data: magic, error: magicError } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink", email: data.email,
    });
    const tokenHash = magic?.properties?.hashed_token;
    if (magicError || !tokenHash) return { ok: false as const, reason: "unavailable" as const };

    await supabaseAdmin.from("email_otps").delete().eq("email", key);
    await supabaseAdmin.from("instagram_auth_pending").delete().eq("id", data.pendingId);
    return { ok: true as const, tokenHash };
  });

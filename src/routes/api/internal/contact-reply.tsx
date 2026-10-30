import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

const schema = z.object({
  contactMessageId: z.string().uuid(),
  subject: z.string().trim().min(1).max(180),
  bodyHtml: z.string().min(1).max(18000),
});

function sanitizeHtml(input: string) {
  return input
    .replace(/<(script|style|iframe|object|embed|form|svg|math)[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<!--([\s\S]*?)-->/g, "")
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+(href|src)\s*=\s*(['"])\s*javascript:[\s\S]*?\2/gi, "")
    .replace(/<(?!\/?(?:p|br|strong|b|em|i|u|ul|ol|li|blockquote|h[1-6]|a|img|span|div)\b)[^>]*>/gi, "")
    .replace(/<(p|br|strong|b|em|i|u|ul|ol|li|blockquote|h[1-6]|a|img|span|div)\b([^>]*)>/gi, (_tag, name: string, attrs: string) => {
      const safeAttrs = attrs
        .replace(/\s+style\s*=\s*("[^"]*"|'[^']*')/gi, "")
        .replace(/\s+(?!href\b|src\b|alt\b|title\b|target\b|rel\b)[a-z-]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
        .replace(/\s+(href|src)\s*=\s*(['"])(.*?)\2/gi, (_a, key: string, quote: string, value: string) => {
          const v = value.trim();
          if ((key.toLowerCase() === "href" || key.toLowerCase() === "src") && !/^(https:\/\/|mailto:)/i.test(v)) return "";
          return " " + key.toLowerCase() + "=" + quote + v.replace(/&/g, "&amp;") + quote;
        });
      return "<" + name.toLowerCase() + safeAttrs + ">";
    });
}

function plainText(html: string) {
  return html.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<\/(p|div|li|blockquote|h[1-6])\s*>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;|&#160;|&#xA0;/gi, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\u00a0/g, " ").trim();
}

export const Route = createFileRoute("/api/internal/contact-reply")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
        if (!token || token.length > 4096) return Response.json({ error: "Authentification requise." }, { status: 401 });
        const { data: authData, error: authError } = await db.auth.getUser(token);
        const user = authData.user;
        if (authError || !user) return Response.json({ error: "Session invalide." }, { status: 401 });
        const [roleResult, staffResult] = await Promise.all([
          db.from("user_roles").select("role").eq("user_id", user.id).in("role", ["admin", "support"]).limit(1),
          db.from("platform_staff").select("department,departments,permissions,active").eq("user_id", user.id).eq("active", true).maybeSingle(),
        ]);
        const staff = staffResult.data as { department?: string; departments?: string[]; permissions?: string[]; active?: boolean } | null;
        const allowed = Boolean(roleResult.data?.length) || Boolean(staff?.active && (staff.department === "support" || staff.departments?.includes("support") || staff.permissions?.includes("support.manage")));
        if (!allowed) return Response.json({ error: "Accès réservé au support ElooGo." }, { status: 403 });
        const parsed = schema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return Response.json({ error: "Vérifiez le sujet et le contenu du message." }, { status: 400 });
        const { data: contact, error: contactError } = await db.from("contact_messages").select("id,name,email,company,message").eq("id", parsed.data.contactMessageId).maybeSingle();
        if (contactError || !contact) return Response.json({ error: "Demande de contact introuvable." }, { status: 404 });
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email) || contact.email.length > 320) return Response.json({ error: "Adresse e-mail du destinataire invalide." }, { status: 422 });
        const htmlBody = sanitizeHtml(parsed.data.bodyHtml).slice(0, 18000);
        const textBody = plainText(htmlBody).slice(0, 18000);
        if (!textBody.replace(/[\s\u00a0\u200B-\u200D\uFEFF]/g, "")) return Response.json({ error: "Le message est vide. Rédigez votre réponse avant de l’envoyer." }, { status: 400 });
        const key = process.env.RESEND_API_KEY;
        const fromAddress = (process.env.EMAIL_FROM || "support@eloogo.app").trim();
        if (!key || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(fromAddress)) return Response.json({ error: "L’envoi d’e-mails n’est pas configuré sur le serveur." }, { status: 503 });
        const { data: authorProfile } = await db.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
        const metadata = { ...((user.app_metadata || {}) as Record<string, unknown>), ...((user.user_metadata || {}) as Record<string, unknown>) };
        const senderName = String(metadata.display_name || metadata.full_name || metadata.name || authorProfile?.full_name || user.email?.split("@")[0] || "Équipe support ElooGo").replace(/[<>\r\n"]/g, " ").trim().slice(0, 100);
        const avatarCandidate = [metadata.avatar_url, metadata.picture, metadata.photo_url, metadata.profile_image_url].find((value) => typeof value === "string" && /^https:\/\//i.test(value));
        const senderAvatar = typeof avatarCandidate === "string" ? avatarCandidate.slice(0, 2000) : null;
        const safeSubject = parsed.data.subject.replace(/[\r\n]/g, " ").slice(0, 180);
        const sentAt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Africa/Porto-Novo" }).format(new Date());
        const avatarUrl = senderAvatar ? senderAvatar.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;") : "";
        const avatarInitial = senderName.trim().charAt(0).toLocaleUpperCase("fr-FR") || "E";
        const avatarMarkup = avatarUrl
          ? '<img src="' + avatarUrl + '" width="40" height="40" alt="" style="display:block;width:40px;height:40px;border-radius:10px;object-fit:cover;border:0;">'
          : '<table role="presentation" width="40" height="40" cellpadding="0" cellspacing="0" border="0" style="width:40px;height:40px;border-collapse:separate;border:1px solid #e2e5eb;border-radius:10px;background:#f1f2f6;"><tr><td width="40" height="40" align="center" valign="middle" style="font-size:16px;font-weight:700;color:#667085;">' + avatarInitial + '</td></tr></table>';
        const emailHtml = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>${safeSubject}</title></head><body style="margin:0;padding:0;background:#ffffff;color:#2b2e2f;font-family:Verdana,Geneva,sans-serif;font-size:14px;line-height:1.65;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;background:#ffffff;"><tr><td align="center" style="padding:20px 12px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:640px;border-collapse:collapse;"><tr><td style="padding:0 0 14px;border-bottom:1px solid #e5e7eb;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr><td width="52" valign="top" style="width:52px;padding:0 12px 0 0;">${avatarMarkup}</td><td valign="middle" style="font-family:Verdana,Geneva,sans-serif;"><div style="margin:0;font-size:14px;font-weight:700;line-height:1.4;color:#1b1d1e;">${senderName} <span style="font-size:13px;font-weight:500;color:#2b2e2f;">(ELOOGO)</span></div><div style="padding-top:3px;font-size:11px;line-height:1.5;color:#64748b;">${sentAt} GMT+1</div></td></tr></table></td></tr><tr><td style="padding:16px 0 14px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;"><tr><td width="52" style="width:52px;padding:0 12px 0 0;font-size:1px;line-height:1px;">&nbsp;</td><td valign="top" style="color:#2b2e2f;font-size:14px;line-height:1.65;overflow-wrap:anywhere;word-break:break-word;"><div style="margin:0;padding:0;overflow-wrap:anywhere;word-break:break-word;">${htmlBody}</div><div style="margin-top:20px;">Cordialement,</div><div style="margin-top:4px;">${senderName} | Spécialiste du Service Client</div><div style="margin-top:8px;font-weight:700;letter-spacing:.04em;">ELOOGO</div></td></tr></table></td></tr></table></td></tr></table></body></html>`;
        const sent = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json", "Idempotency-Key": "eloogo-contact-reply-" + parsed.data.contactMessageId + "-" + Date.now() }, body: JSON.stringify({ from: "Support ElooGo <" + fromAddress + ">", to: [contact.email], reply_to: "support+" + contact.id + "@eloogo.app", subject: safeSubject, html: emailHtml, text: textBody + "\n\nCordialement,\n" + senderName + " | Spécialiste du service client\nELOOGO" }) });
        const result = await sent.json().catch(() => ({})) as { id?: string; message?: string };
        if (!sent.ok) {
          await db.from("contact_message_replies").insert({ contact_message_id: contact.id, author_id: user.id, body_html: "[[ELOOGO_HTML_V1]]:" + htmlBody, body_text: textBody, author_name: senderName, author_avatar_url: senderAvatar, delivery_status: "failed", delivery_error: String(result.message || "Échec Resend").slice(0, 500) });
          return Response.json({ error: "Resend n’a pas pu envoyer l’e-mail. Vérifiez la configuration et réessayez." }, { status: 502 });
        }
        const { error: historyError } = await db.from("contact_message_replies").insert({ contact_message_id: contact.id, author_id: user.id, body_html: "[[ELOOGO_HTML_V1]]:" + htmlBody, body_text: textBody, author_name: senderName, author_avatar_url: senderAvatar, resend_email_id: result.id || null, delivery_status: "sent" });
        if (historyError) return Response.json({ error: "E-mail envoyé, mais l’enregistrement de l’historique a échoué. Contactez l’administrateur." }, { status: 502 });
        await db.from("contact_messages").update({ handled: true }).eq("id", contact.id);
        return Response.json({ ok: true, emailId: result.id || null });
      },
    },
  },
});

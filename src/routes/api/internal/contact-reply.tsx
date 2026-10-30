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
  return html.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<\/(p|div|li|blockquote|h[1-6])\s*>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').trim();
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
        if (!textBody) return Response.json({ error: "Le message est vide." }, { status: 400 });
        const key = process.env.RESEND_API_KEY;
        const fromAddress = (process.env.EMAIL_FROM || "support@eloogo.app").trim();
        if (!key || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(fromAddress)) return Response.json({ error: "L’envoi d’e-mails n’est pas configuré sur le serveur." }, { status: 503 });
        const safeName = String(contact.name || "Bonjour").replace(/[<>\r\n"]/g, " ").slice(0, 100);
        const safeSubject = parsed.data.subject.replace(/[\r\n]/g, " ").slice(0, 180);
        const emailHtml = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><title>${safeSubject}</title></head><body style="margin:0;background-color:#f4f6fb;font-family:Arial,Helvetica,sans-serif;color:#172033;font-size:14px;line-height:1.6;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f6fb;"><tr><td align="center" style="padding:28px 12px;"><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:14px;"><tr><td style="padding:26px 28px;background-color:#111827;color:#ffffff;font-size:22px;line-height:1.3;font-weight:bold;">ElooGo <span style="font-size:12px;font-weight:normal;color:#cbd5e1;">· Service client</span></td></tr><tr><td style="padding:28px;font-size:14px;line-height:1.7;color:#172033;"><p style="font-size:14px;line-height:1.7;color:#172033;margin:0 0 16px;">Bonjour ${safeName},</p><div style="font-size:14px;line-height:1.7;color:#172033;">${htmlBody}</div><p style="font-size:14px;line-height:1.7;color:#172033;margin:24px 0 0;">Cordialement,<br><strong>L’équipe ElooGo</strong></p></td></tr><tr><td style="padding:16px 28px;background-color:#f8fafc;border-top:1px solid #e5e7eb;font-size:11px;line-height:1.5;color:#64748b;">Ce message fait suite à votre prise de contact avec ElooGo. Vous pouvez répondre directement à cet e-mail pour poursuivre l’échange.</td></tr></table></td></tr></table></body></html>`;
        const sent = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json", "Idempotency-Key": "eloogo-contact-reply-" + parsed.data.contactMessageId + "-" + Date.now() }, body: JSON.stringify({ from: "Support ElooGo <" + fromAddress + ">", to: [contact.email], reply_to: fromAddress, subject: safeSubject, html: emailHtml, text: "Bonjour " + safeName + ",\n\n" + textBody + "\n\nCordialement,\nL’équipe ElooGo" }) });
        const result = await sent.json().catch(() => ({})) as { id?: string; message?: string };
        if (!sent.ok) {
          await db.from("contact_message_replies").insert({ contact_message_id: contact.id, author_id: user.id, body_html: htmlBody, body_text: textBody, delivery_status: "failed", delivery_error: String(result.message || "Échec Resend").slice(0, 500) });
          return Response.json({ error: "Resend n’a pas pu envoyer l’e-mail. Vérifiez la configuration et réessayez." }, { status: 502 });
        }
        const { error: historyError } = await db.from("contact_message_replies").insert({ contact_message_id: contact.id, author_id: user.id, body_html: htmlBody, body_text: textBody, resend_email_id: result.id || null, delivery_status: "sent" });
        if (historyError) return Response.json({ error: "E-mail envoyé, mais l’enregistrement de l’historique a échoué. Contactez l’administrateur." }, { status: 502 });
        await db.from("contact_messages").update({ handled: true }).eq("id", contact.id);
        return Response.json({ ok: true, emailId: result.id || null });
      },
    },
  },
});

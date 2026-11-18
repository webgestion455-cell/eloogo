import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { authorizePlatformSupport } from "@/lib/server/authorization";
import { formatMessageDateUtc } from "@/lib/message-date";
import { sendCloudflareEmail } from "@/lib/cloudflare-email.server";

const schema = z.object({
  contactMessageId: z.string().uuid(),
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
        if (!(await authorizePlatformSupport(db, user.id, token))) return Response.json({ error: "Accès réservé au support ElooGo." }, { status: 403 });
        const parsed = schema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return Response.json({ error: "Vérifiez le contenu du message." }, { status: 400 });
        const { data: contact, error: contactError } = await db.from("contact_messages").select("id,name,email,company,message,topic,created_at").eq("id", parsed.data.contactMessageId).maybeSingle();
        if (contactError || !contact) return Response.json({ error: "Demande de contact introuvable." }, { status: 404 });
        const { data: priorReplies } = await db.from("contact_message_replies").select("id,author_id,author_name,author_avatar_url,body_html,body_text,delivery_status,created_at").eq("contact_message_id", contact.id).in("delivery_status", ["sent", "received"]).order("created_at", { ascending: false }).limit(100);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email) || contact.email.length > 320) return Response.json({ error: "Adresse e-mail du destinataire invalide." }, { status: 422 });
        const htmlBody = sanitizeHtml(parsed.data.bodyHtml).slice(0, 18000);
        const textBody = plainText(htmlBody).slice(0, 18000);
        if (!textBody.replace(/[\s\u00a0\u200B-\u200D\uFEFF]/g, "")) return Response.json({ error: "Le message est vide. Rédigez votre réponse avant de l’envoyer." }, { status: 400 });
        const cloudflareKey = process.env.CF_EMAIL_API_TOKEN;
        const fromAddress = (process.env.EMAIL_FROM || "support@eloogo.app").trim();
        if (!cloudflareKey || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(fromAddress)) return Response.json({ error: "L’envoi d’e-mails n’est pas configuré sur le serveur." }, { status: 503 });
        const [{ data: authorProfile }, { data: platformSettings }, { data: platformStaff }] = await Promise.all([
          db.from("profiles").select("full_name,avatar_url").eq("id", user.id).maybeSingle(),
          db.from("platform_settings").select("email_brand_logo_url,email_default_title,email_default_signoff").eq("id", 1).maybeSingle(),
          db.from("platform_staff").select("display_name,email_title,email_signoff").eq("user_id", user.id).eq("active", true).maybeSingle(),
        ]);
        const metadata = { ...((user.app_metadata || {}) as Record<string, unknown>), ...((user.user_metadata || {}) as Record<string, unknown>) };
        const senderName = String(metadata.display_name || metadata.full_name || metadata.name || platformStaff?.display_name || authorProfile?.full_name || user.email?.split("@")[0] || "Équipe support ElooGo").replace(/[<>\r\n"]/g, " ").trim().slice(0, 100);
        const avatarCandidate = [metadata.avatar_url, metadata.picture, metadata.photo_url, metadata.profile_image_url, authorProfile?.avatar_url].find((value) => typeof value === "string" && /^https:\/\//i.test(value));
        const senderAvatar = typeof avatarCandidate === "string" ? avatarCandidate.slice(0, 2000) : null;
        const senderTitle = String(metadata.professional_title || platformStaff?.email_title || platformSettings?.email_default_title || "Équipe ElooGo").replace(/[<>\\r\\n"]/g, " ").trim().slice(0, 160);
        const senderSignoff = String(metadata.email_signoff || platformStaff?.email_signoff || platformSettings?.email_default_signoff || "Cordialement,").replace(/[<>\\r\\n"]/g, " ").trim().slice(0, 160);
        const brandLogo = typeof platformSettings?.email_brand_logo_url === "string" && /^https:\/\//i.test(platformSettings.email_brand_logo_url) ? platformSettings.email_brand_logo_url : "https://eloogo.app/icon-512.png";
        const safeSubject = "ElooGo | Suivi de votre demande";
        const priorAgentIdentities = new Map<string, { title: string; signoff: string }>();
        await Promise.all((priorReplies || []).filter((reply: any) => reply.author_id).map(async (reply: any) => {
          const { data } = await db.auth.admin.getUserById(reply.author_id);
          const meta = { ...((data.user?.app_metadata || {}) as Record<string, unknown>), ...((data.user?.user_metadata || {}) as Record<string, unknown>) };
          priorAgentIdentities.set(reply.author_id, {
            title: String(meta.professional_title || platformSettings?.email_default_title || "Équipe ElooGo").replace(/[<>\\r\\n"]/g, " ").trim().slice(0, 160),
            signoff: String(meta.email_signoff || platformSettings?.email_default_signoff || "Cordialement,").replace(/[<>\\r\\n"]/g, " ").trim().slice(0, 160),
          });
        }));
        const escapeEmail = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
        const threadItems = [
          { name: senderName, avatar: senderAvatar, date: new Date().toISOString(), html: htmlBody, type: "support" as const, title: senderTitle, signoff: senderSignoff },
          ...(priorReplies || []).map((reply) => ({
            name: reply.author_name || (reply.delivery_status === "received" ? contact.name : "ElooGo"),
            avatar: reply.author_avatar_url || null,
            date: reply.created_at,
            html: reply.body_html?.startsWith("[[ELOOGO_HTML_V1]]:") ? reply.body_html.slice("[[ELOOGO_HTML_V1]]:".length) : reply.body_html || "<p>" + escapeEmail(reply.body_text || "") + "</p>",
            type: reply.delivery_status === "received" ? "customer" as const : "support" as const,
            title: reply.author_id ? priorAgentIdentities.get(reply.author_id)?.title || senderTitle : senderTitle,
            signoff: reply.author_id ? priorAgentIdentities.get(reply.author_id)?.signoff || senderSignoff : senderSignoff,
          })),
          { name: contact.name || "Vous", avatar: null, date: contact.created_at || new Date().toISOString(), html: "<p>" + escapeEmail(contact.message || "").replace(/\r?\n/g, "<br>") + "</p>", type: "customer" as const, title: "", signoff: "" },
        ];
        const threadHtml = threadItems.map((item, index) => {
          const date = formatMessageDateUtc(item.date);
          const label = item.type === "support" ? "ELOOGO" : "CLIENT";
          const name = escapeEmail(item.name);
          const initials = escapeEmail((item.name.trim().charAt(0) || (item.type === "support" ? "E" : "C")).toLocaleUpperCase("fr-FR"));
          const profile = typeof item.avatar === "string" && /^https:\/\//i.test(item.avatar)
            ? '<img src="' + escapeEmail(item.avatar) + '" width="40" height="40" alt="" style="display:block;width:40px;height:40px;border-radius:5px;object-fit:cover;border:1px solid #e4e7ec;">'
            : '<table role="presentation" width="40" height="40" cellpadding="0" cellspacing="0" border="0" style="width:40px;height:40px;border-collapse:separate;border-radius:5px;background:#eef2f7;border:1px solid #e4e7ec;"><tr><td align="center" valign="middle" style="font-family:Verdana,Geneva,sans-serif;font-size:16px;font-weight:700;color:#475467;">' + initials + '</td></tr></table>';
          const separator = '<tr><td colspan="2" style="padding:18px 0 14px;border-top:1px solid #e4e7ec;font-size:1px;line-height:1px;">&nbsp;</td></tr>';
          return separator + '<tr><td width="54" style="width:54px;padding:0 14px 0 0;vertical-align:top;">' + profile + '</td><td style="padding:0;vertical-align:top;font-family:Georgia,Times New Roman,serif;"><div style="font-size:15px;line-height:22px;color:#202124;"><strong style="font-weight:700;">' + name + '</strong> <span style="font-weight:400;text-transform:uppercase;color:#667085;font-size:11px;">(' + label + ')</span></div><div style="font-size:13px;line-height:20px;color:#667085;font-weight:400;padding-top:3px;padding-bottom:10px;">' + date + '</div><div class="eloogo-message-body" style="display:block!important;position:static!important;height:auto!important;max-height:none!important;overflow:visible!important;clear:both;margin:0;padding:0;font-size:14px;line-height:24px;color:#2b2e2f;overflow-wrap:anywhere;word-break:break-word;">' + item.html + '</div>' + (item.type === "support" ? '<div style="display:block;width:100%;padding:35px 0 0;font-family:Georgia,Times New Roman,serif;font-size:14px;line-height:22px;color:#2b2e2f;font-weight:400;white-space:normal!important;word-break:normal!important;overflow-wrap:break-word!important;hyphens:none!important;"><p style="display:block;margin:0 0 8px;padding:0;font-weight:400;white-space:normal!important;word-break:normal!important;overflow-wrap:break-word!important;hyphens:none!important;">' + escapeEmail(item.signoff || senderSignoff) + '</p><p style="display:block;margin:0 0 8px;padding:0;font-weight:400;white-space:normal!important;word-break:normal!important;overflow-wrap:break-word!important;hyphens:none!important;">' + name + ' | ' + escapeEmail(item.title || senderTitle) + '</p><p style="display:block;margin:0;padding:0;font-weight:400;white-space:normal!important;word-break:normal!important;overflow-wrap:break-word!important;hyphens:none!important;">ELOOGO</p></div>' : '') + '</td></tr>';
        }).join("");
        const threadRows = threadHtml;
        const threadHtmlTable = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">' + threadRows + '</table>';
        const emailHtml = '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>' + escapeEmail(safeSubject) + '</title><style type="text/css">.eloogo-message-body p{display:block!important;position:static!important;height:auto!important;max-height:none!important;overflow:visible!important;margin:0 0 14px!important;padding:0!important;line-height:24px!important}.eloogo-message-body div{position:static!important;max-height:none!important;overflow:visible!important}.eloogo-message-body img{max-width:100%!important;height:auto!important}</style></head><body style="margin:0;padding:0;background:#ffffff;color:#2b2e2f;font-family:Georgia,Times New Roman,serif;font-size:14px;line-height:1.65;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;background:#ffffff;"><tr><td align="center" style="padding:20px 12px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:640px;border-collapse:collapse;"><tr><td align="center" style="padding:0 0 22px;"><img src="' + escapeEmail(brandLogo) + '" width="48" height="48" alt="ElooGo" style="display:block;width:48px;height:48px;object-fit:contain;border:0;"></td></tr><tr><td style="padding:0 0 18px;">' + threadHtmlTable + '</td></tr></table></td></tr></table></body></html>';
        const result = await sendCloudflareEmail({
          to: contact.email,
          sender: { name: "ElooGo", email: fromAddress },
          subject: safeSubject,
          htmlContent: emailHtml,
          textContent: textBody + "\n\n" + senderSignoff + "\n\n" + senderName + " | " + senderTitle + "\n\nElooGo",
          replyTo: { email: "support+" + contact.id + "@eloogo.app" },
          idempotencyKey: "eloogo-contact-reply-" + parsed.data.contactMessageId + "-" + Date.now(),
        });
        if (!result.ok) {
          await db.from("contact_message_replies").insert({ contact_message_id: contact.id, author_id: user.id, body_html: "[[ELOOGO_HTML_V1]]:" + htmlBody, body_text: textBody, author_name: senderName, author_avatar_url: senderAvatar, delivery_status: "failed", delivery_error: String(result.error || "Échec Cloudflare Email Sending").slice(0, 500) });
          return Response.json({ error: "Cloudflare Email Sending n’a pas pu envoyer l’e-mail. Vérifiez la configuration et réessayez." }, { status: 502 });
        }
        const { error: historyError } = await db.from("contact_message_replies").insert({ contact_message_id: contact.id, author_id: user.id, body_html: "[[ELOOGO_HTML_V1]]:" + htmlBody, body_text: textBody, author_name: senderName, author_avatar_url: senderAvatar, provider_message_id: result.id || null, delivery_status: "sent" });
        if (historyError) return Response.json({ error: "E-mail envoyé, mais l’enregistrement de l’historique a échoué. Contactez l’administrateur." }, { status: 502 });
        await db.from("contact_messages").update({ handled: true }).eq("id", contact.id);
        return Response.json({ ok: true, emailId: result.id || null });
      },
    },
  },
});

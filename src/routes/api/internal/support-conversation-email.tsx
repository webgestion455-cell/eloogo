import { createFileRoute } from "@tanstack/react-router";
import { formatMessageDateInTimeZone } from "@/lib/message-date";
import { resolveRecipientTimeZone } from "@/lib/server/recipient-timezone";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { authorizePlatformSupport } from "@/lib/server/authorization";

const schema = z.object({ conversationId: z.string().uuid(), bodyHtml: z.string().min(1).max(18000) });
function sanitizeHtml(input: string) {
  return input.replace(/<(script|style|iframe|object|embed|form|svg|math)[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<!--([\s\S]*?)-->/g, "")
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+(href|src)\s*=\s*(['"])\s*javascript:[\s\S]*?\2/gi, "")
    .replace(/<(?!\/?(?:p|br|strong|b|em|i|u|ul|ol|li|blockquote|h[1-6]|a|img|span|div)\b)[^>]*>/gi, "")
    .slice(0, 18000);
}
function plainText(html: string) { return html.replace(/<br\s*\/?\s*>/gi,"\n").replace(/<\/(p|div|li|blockquote|h[1-6])\s*>/gi,"\n").replace(/<[^>]+>/g," ").replace(/&nbsp;/gi," ").trim(); }
function esc(v: string) { return v.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;"); }

export const Route = createFileRoute("/api/internal/support-conversation-email")({
  server: { handlers: { POST: async ({ request }) => {
    const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i,"").trim();
    if (!token || token.length > 4096) return Response.json({ error: "Authentification requise." }, { status: 401 });
    const { data: authData, error: authError } = await db.auth.getUser(token);
    const user = authData.user;
    if (authError || !user) return Response.json({ error: "Session invalide." }, { status: 401 });
    const { data: staffResult } = await db.from("platform_staff").select("department,departments,permissions,active,display_name,email_title,email_signoff").eq("user_id", user.id).eq("active", true).maybeSingle();
    const staff = staffResult as {department?:string;departments?:string[];permissions?:string[];active?:boolean;display_name?:string;email_title?:string;email_signoff?:string}|null;
    if (!(await authorizePlatformSupport(db, user.id, token)))
      return Response.json({ error: "Accès réservé au support ElooGo." }, { status: 403 });
    const parsed = schema.safeParse(await request.json().catch(()=>null));
    if (!parsed.success) return Response.json({ error: "Contenu du message invalide." }, { status: 400 });
    const { data: conversation, error: convError } = await db.from("eloogo_support_conversations")
      .select("id,tenant_id,subject,created_at").eq("id", parsed.data.conversationId).maybeSingle();
    if (convError || !conversation) return Response.json({ error: "Conversation introuvable." }, { status: 404 });
    const { data: tenant, error: tenantError } = await db.from("tenants").select("id,name,email,created_by").eq("id", conversation.tenant_id).maybeSingle();
    if (tenantError || !tenant) return Response.json({ error: "Entreprise introuvable." }, { status: 404 });
    let recipientUserId: string | null = tenant.created_by || null;
    let recipient = String(tenant.email || "").trim().toLowerCase();
    if (!recipient && tenant.created_by) {
      const { data } = await db.auth.admin.getUserById(tenant.created_by);
      recipient = String(data.user?.email || "").trim().toLowerCase();
    }
    if (!recipient) {
      const { data: members } = await db.from("tenant_members").select("user_id,role").eq("tenant_id", tenant.id).in("role", ["owner","admin","proprietaire","administrateur"]).limit(10);
      for (const member of members || []) {
        const { data } = await db.auth.admin.getUserById(member.user_id);
        if (data.user?.email) { recipient = data.user.email.trim().toLowerCase(); recipientUserId = member.user_id; break; }
      }
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient) || recipient.length > 320)
      return Response.json({ error: "Aucune adresse e-mail valide n’est configurée pour cette entreprise." }, { status: 422 });
    const html = sanitizeHtml(parsed.data.bodyHtml);
    const textBody = plainText(html).slice(0,18000);
    if (!textBody.replace(/[\s\u00a0\u200B-\u200D\uFEFF]/g,"")) return Response.json({error:"Le message est vide."},{status:400});
    const apiKey = process.env.RESEND_API_KEY;
    const from = (process.env.EMAIL_FROM || "support@eloogo.app").trim();
    if (!apiKey || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(from)) return Response.json({error:"L’envoi d’e-mails n’est pas configuré sur le serveur."},{status:503});
    const [{ data: authorProfile }, { data: platformSettings }] = await Promise.all([
      db.from("profiles").select("full_name,avatar_url").eq("id", user.id).maybeSingle(),
      db.from("platform_settings").select("email_brand_logo_url,email_default_title,email_default_signoff").eq("id", 1).maybeSingle(),
    ]);
    const metadata = { ...((user.app_metadata || {}) as Record<string, unknown>), ...((user.user_metadata || {}) as Record<string, unknown>) };
    const senderName = String(metadata.display_name || metadata.full_name || metadata.name || staff?.display_name || authorProfile?.full_name || user.email?.split("@")[0] || "Équipe support ElooGo").replace(/[<>\r\n"]/g, " ").trim().slice(0, 100);
    const avatarCandidate = [metadata.avatar_url, metadata.picture, metadata.photo_url, metadata.profile_image_url, authorProfile?.avatar_url].find((value) => typeof value === "string" && /^https:\/\//i.test(value));
    const senderAvatar = typeof avatarCandidate === "string" ? avatarCandidate.slice(0, 2000) : null;
    const senderTitle = String(metadata.professional_title || staff?.email_title || platformSettings?.email_default_title || "Équipe ElooGo").replace(/[<>\\r\\n"]/g, " ").trim().slice(0, 160);
    const senderSignoff = String(metadata.email_signoff || staff?.email_signoff || platformSettings?.email_default_signoff || "Cordialement,").replace(/[<>\\r\\n"]/g, " ").trim().slice(0, 160);
    const brandLogo = typeof platformSettings?.email_brand_logo_url === "string" && /^https:\/\//i.test(platformSettings.email_brand_logo_url) ? platformSettings.email_brand_logo_url : "https://eloogo.app/icon-512.png";
    const safeSubject = "ElooGo | " + String(conversation.subject || "Suivi de votre demande").replace(/[\r\n]/g, " ").slice(0, 160);
    const escapeEmail = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    // Include the complete conversation in the email, newest message first,
    // matching the public contact-form reply thread.
    const { data: conversationMessages } = await db.from("eloogo_support_messages")
      .select("id,sender_id,sender_type,body,created_at,attachment_path,attachment_name,attachment_mime_type,attachment_size")
      .eq("conversation_id", conversation.id)
      .order("created_at", { ascending: false })
      .limit(100);
    const messageRows = await Promise.all((conversationMessages || []).map(async (message: any) => {
      if (typeof message.attachment_path !== "string") return { ...message, email_attachment_url: null };
      const { data } = await db.storage.from("eloogo-support-attachments").createSignedUrl(message.attachment_path, 60 * 60, { download: message.attachment_name || true });
      return { ...message, email_attachment_url: data?.signedUrl || null };
    }));
    // Resolve each historical ElooGo sender using the same identity precedence as
    // the currently replying agent. profiles.full_name alone can contain a generic
    // support label and must never overwrite the agent's real display name.
    const supportSenderIds = [...new Set(messageRows.filter((m: any) => m.sender_type === "eloogo" && typeof m.sender_id === "string").map((m: any) => m.sender_id))];
    const profileNames = new Map<string, string>();
    const profileAvatars = new Map<string, string>();
    const profileTitles = new Map<string, string>();
    const profileSignoffs = new Map<string, string>();
    if (supportSenderIds.length) {
      const { data: profiles } = await db.from("profiles").select("*").in("id", supportSenderIds);
      const profileById = new Map((profiles || []).map((profile: any) => [profile.id, profile]));
      for (const senderId of supportSenderIds) {
        const { data: historicalAuth } = await db.auth.admin.getUserById(senderId);
        const historicalUser = historicalAuth?.user;
        const historicalMetadata = {
          ...((historicalUser?.app_metadata || {}) as Record<string, unknown>),
          ...((historicalUser?.user_metadata || {}) as Record<string, unknown>),
        };
        const historicalProfile = profileById.get(senderId) || {};
        const historicalName = [
          historicalMetadata.display_name,
          historicalMetadata.full_name,
          historicalMetadata.name,
          historicalProfile.full_name,
          historicalProfile.display_name,
          historicalUser?.email?.split("@")[0],
        ].find((value) => typeof value === "string" && value.trim() && value.trim().toLowerCase() !== "équipe support eloogo");
        if (historicalName) profileNames.set(senderId, String(historicalName).replace(/[<>\\r\\n"]/g, " ").trim().slice(0, 100));
        const historicalAvatar = [
          historicalMetadata.avatar_url, historicalMetadata.picture, historicalMetadata.photo_url, historicalMetadata.profile_image_url,
          historicalProfile.avatar_url, historicalProfile.photo_url, historicalProfile.avatar, historicalProfile.profile_image_url, historicalProfile.picture,
        ].find((value) => typeof value === "string" && /^https:\/\//i.test(value));
        if (typeof historicalAvatar === "string") profileAvatars.set(senderId, historicalAvatar.slice(0, 2000));
        const historicalTitle = historicalMetadata.professional_title;
        const historicalSignoff = historicalMetadata.email_signoff;
        if (typeof historicalTitle === "string" && historicalTitle.trim()) profileTitles.set(senderId, historicalTitle.replace(/[<>\\r\\n"]/g, " ").trim().slice(0, 160));
        if (typeof historicalSignoff === "string" && historicalSignoff.trim()) profileSignoffs.set(senderId, historicalSignoff.replace(/[<>\\r\\n"]/g, " ").trim().slice(0, 160));
      }
    }
    const recipientTimeZone = await resolveRecipientTimeZone(recipientUserId);
    const dateFormat = (value: string) => formatMessageDateInTimeZone(value, recipientTimeZone);
    // Email clients often strip inline SVG, so use hosted SVG files via <img>:
    // support agents keep their real profile photo when available; otherwise use
    // a professional SVG avatar. Company messages always use a building SVG.
    const profileFor = (avatar: string | null, kind: "support" | "business") => {
      const safeAvatar = avatar && /^https:\/\//i.test(avatar) ? avatar : null;
      const fallback = kind === "support"
        ? "https://eloogo.app/avatars/eloogo-support.svg"
        : "https://eloogo.app/avatars/business.svg";
      const src = safeAvatar || fallback;
      return '<img src="' + escapeEmail(src) + '" width="40" height="40" alt="' + (kind === "support" ? "Profil du support ElooGo" : "Profil de l’entreprise") + '" style="display:block;width:40px;height:40px;border-radius:5px;object-fit:cover;border:1px solid #e4e7ec;background:#f8fafc;">';
    };
    const threadRows = messageRows.map((message: any, index: number) => {
      const isSupport = message.sender_type === "eloogo";
      const isCurrent = message.sender_id === user.id && message.body === "[[ELOOGO_HTML_V1]]:" + parsed.data.bodyHtml;
      const name = isSupport ? (isCurrent ? senderName : (profileNames.get(message.sender_id) || "Équipe support ElooGo")) : (tenant.name || "Entreprise");
      const storedBody = String(message.body || "");
      const storedHtml = storedBody.startsWith("[[ELOOGO_HTML_V1]]:") ? storedBody.slice("[[ELOOGO_HTML_V1]]:".length) : storedBody;
      const bodyLooksHtml = /<(?:p|br|strong|b|em|i|u|ul|ol|li|blockquote|h[1-6]|a|img|span|div)\b/i.test(storedHtml);
      const bodyHtml = isCurrent ? html : bodyLooksHtml ? sanitizeHtml(storedHtml) : "<p>" + esc(storedHtml).replace(/\r?\n/g, "<br>") + "</p>";
      const label = isSupport ? "ELOOGO" : "ENTREPRISE";
      const date = dateFormat(message.created_at);
      const profile = profileFor(isCurrent ? senderAvatar : (isSupport ? profileAvatars.get(message.sender_id) || null : null), isSupport ? "support" : "business");
      const separator = '<tr><td colspan="2" style="padding:18px 0 14px;border-top:1px solid #e4e7ec;font-size:1px;line-height:1px;">&nbsp;</td></tr>';
      const attachment = message.email_attachment_url ? '<div style="margin-top:12px;font-family:Arial,sans-serif"><div style="font-size:12px;line-height:1.5;color:#202124;margin-bottom:3px">Attachments</div><div style="font-size:13px;line-height:1.55"><a href="' + escapeEmail(message.email_attachment_url) + '" style="color:#1a73e8;text-decoration:underline">' + escapeEmail(String(message.attachment_name || "attachment").slice(0,180)) + '</a></div></div>' : "";
      const messageTitle = isCurrent ? senderTitle : (profileTitles.get(message.sender_id) || senderTitle);
      const messageSignoff = isCurrent ? senderSignoff : (profileSignoffs.get(message.sender_id) || senderSignoff);
      // Keep the signature in its own presentation table, matching the
      // proven ElooGo Live email signature structure. Do not use div/p layout
      // here: some recipient email clients corrupt glyphs in that structure.
      const signature = isSupport
        ? '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;table-layout:auto;margin:0;font-family:Arial,Helvetica,sans-serif!important;color:#2b2e2f;word-break:normal!important;word-wrap:normal!important;overflow-wrap:normal!important;font-variant-ligatures:none;letter-spacing:normal;"><tr><td height="35" style="height:35px;padding:0;font-size:1px;line-height:35px;">&nbsp;</td></tr><tr><td style="padding:0 0 8px;font-family:Arial,Helvetica,sans-serif!important;font-size:14px;line-height:22px;font-variant-ligatures:none;letter-spacing:normal;vertical-align:top;white-space:normal!important;word-break:normal!important;word-wrap:normal!important;overflow-wrap:normal!important;hyphens:none!important;">'+escapeEmail(messageSignoff)+'</td></tr><tr><td style="padding:0 0 8px;font-family:Arial,Helvetica,sans-serif!important;font-size:14px;line-height:22px;font-variant-ligatures:none;letter-spacing:normal;vertical-align:top;white-space:normal!important;word-break:normal!important;word-wrap:normal!important;overflow-wrap:normal!important;hyphens:none!important;">'+escapeEmail(name)+(messageTitle?' | '+escapeEmail(messageTitle):'')+'</td></tr><tr><td style="padding:0;font-family:Arial,Helvetica,sans-serif!important;font-size:14px;line-height:22px;font-weight:400;font-variant-ligatures:none;letter-spacing:normal;vertical-align:top;white-space:normal!important;word-break:normal!important;word-wrap:normal!important;overflow-wrap:normal!important;hyphens:none!important;">ELOOGO</td></tr></table>'
        : "";
      return separator + '<tr><td width="54" style="width:54px;padding:0 14px 0 0;vertical-align:top;">' + profile + '</td><td style="padding:0;vertical-align:top;font-family:Georgia,Times New Roman,serif;word-break:normal!important;overflow-wrap:break-word!important;">' + '<div style="font-size:15px;line-height:22px;color:#202124;"><strong style="font-weight:700;">' + escapeEmail(name) + '</strong> <span style="font-weight:400;text-transform:uppercase;color:#667085;font-size:11px;">(' + label + ')</span></div><div style="font-size:13px;line-height:20px;color:#667085;font-weight:400;padding-top:3px;padding-bottom:10px;">' + date + '</div><div class="eloogo-message-body" style="display:block!important;position:static!important;height:auto!important;max-height:none!important;overflow:visible!important;clear:both;margin:0;padding:0;font-size:14px;line-height:24px;color:#2b2e2f;overflow-wrap:anywhere;word-break:break-word;">' + bodyHtml + '</div>' + attachment + signature + '</td></tr>';
    }).join("");
    if (!threadRows) return Response.json({ error: "Impossible de charger l’historique de la conversation." }, { status: 502 });
    const textThread = messageRows.map((message: any) => {
      const isSupport = message.sender_type === "eloogo";
      const isCurrent = message.sender_id === user.id && message.body === "[[ELOOGO_HTML_V1]]:" + parsed.data.bodyHtml;
      const name = isSupport ? (isCurrent ? senderName : (profileNames.get(message.sender_id) || "Équipe support ElooGo")) : (tenant.name || "Entreprise");
      const rawBody = String(message.body || "");
      const readableBody = rawBody.startsWith("[[ELOOGO_HTML_V1]]:") ? rawBody.slice("[[ELOOGO_HTML_V1]]:".length) : rawBody;
      return name + " (" + dateFormat(message.created_at) + ")\\n" + plainText(isCurrent ? html : readableBody);
    }).join("\\n\\n------------------------------\\n\\n");
    const threadHtmlTable = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">' + threadRows + '</table>';
    const emailHtml = '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>' + escapeEmail(safeSubject) + '</title><style type="text/css">.eloogo-message-body p{display:block!important;position:static!important;height:auto!important;max-height:none!important;overflow:visible!important;margin:0 0 14px!important;padding:0!important;line-height:24px!important}.eloogo-message-body div{position:static!important;max-height:none!important;overflow:visible!important}.eloogo-message-body img{max-width:100%!important;height:auto!important}</style></head><body style="margin:0;padding:0;background:#ffffff;color:#2b2e2f;font-family:Georgia,Times New Roman,serif;font-size:14px;line-height:1.65;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;background:#ffffff;"><tr><td align="center" style="padding:20px 12px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:640px;border-collapse:collapse;"><tr><td align="center" style="padding:0 0 22px;"><img src="' + escapeEmail(brandLogo) + '" width="48" height="48" alt="ElooGo" style="display:block;width:48px;height:48px;object-fit:contain;border:0;"></td></tr><tr><td style="padding:0 0 18px;">' + threadHtmlTable + '</td></tr></table></td></tr></table></body></html>';
    const response = await fetch("https://api.resend.com/emails", { method:"POST", headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json"}, body:JSON.stringify({from:"ElooGo <"+from+">",to:[recipient],reply_to:"business-support+"+conversation.id+"@eloogo.app",subject:safeSubject,html:emailHtml,text:textThread + "\\n\\n" + senderSignoff + "\\n\\n" + senderName + " | " + senderTitle + "\\n\\nElooGo",headers:{"X-ElooGo-Conversation-ID":conversation.id}}) });
    const result = await response.json().catch(()=>({}));
    if (!response.ok) return Response.json({error:"Resend a refusé l’envoi de l’e-mail."},{status:502});
    return Response.json({ok:true,sent:true,to:recipient,emailId:result.id||null});
  }}}
});
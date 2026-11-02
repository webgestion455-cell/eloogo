import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { storeInboundEmailAttachments } from "@/lib/server/store-inbound-email-attachments";

const encoder = new TextEncoder();

function decodeBase64(value: string) {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function constantTimeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function verifySignature(rawBody: string, request: Request, secret: string) {
  const id = request.headers.get("svix-id") || "";
  const timestamp = request.headers.get("svix-timestamp") || "";
  const signatures = request.headers.get("svix-signature") || "";
  if (!id || !timestamp || !signatures) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;
  const keyText = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  let keyBytes: Uint8Array;
  try { keyBytes = decodeBase64(keyText); } catch { return false; }
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(id + "." + timestamp + "." + rawBody));
  const expected = btoa(String.fromCharCode(...new Uint8Array(signature)));
  return signatures.split(" ").some((part) => {
    const [version, value] = part.split(",");
    return version === "v1" && constantTimeEqual(value || "", expected);
  });
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}


function stripQuotedReply(value: string) {
  const normalized = value.replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ").replace(/[\u200B-\u200D\uFEFF]/g, "");
  const lines = normalized.split("\n");
  const markers = [
    /^\s*On .{1,300}wrote:\s*$/i,
    /^\s*Le .{1,300}a écrit\s*:?\s*$/i,
    /^\s*Am .{1,300}schrieb .{1,180}:?\s*$/i,
    /^\s*Il .{1,300}ha scritto .{0,180}:?\s*$/i,
    /^\s*El .{1,300}escribió:?\s*$/i,
    /^\s*From:\s*.+$/i, /^\s*De\s*:\s*.+$/i,
    /^\s*Von:\s*.+$/i, /^\s*Sent:\s*.+$/i, /^\s*Envoyé\s*:\s*.+$/i,
    /^\s*-{2,}\s*(Original Message|Forwarded message|Message d'origine|Ursprüngliche Nachricht)\s*-*\s*$/i,
    /^\s*_{5,}\s*$/,
    /^\s*>/
  ];
  const footer = [
    /^\s*Gesendet mit der GMX Mail App\s*$/i,
    /^\s*Sent from my (iPhone|iPad|Android|Samsung Galaxy).{0,80}$/i,
    /^\s*Envoyé depuis mon (iPhone|iPad|Android).{0,80}$/i,
    /^\s*Envoyé de mon (iPhone|iPad).{0,80}$/i,
    /^\s*Get Outlook for (iOS|Android)\s*$/i,
    /^\s*Sent from Yahoo Mail\s*$/i,
    /^\s*Télécharger Outlook pour (iOS|Android)\s*$/i,
    /^\s*Diese Nachricht wurde mit der GMX Mail App gesendet\s*$/i
  ];
  let cutAt = lines.length;
  for (let i = 0; i < lines.length; i++) {
    if (markers.some((marker) => marker.test(lines[i])) || footer.some((marker) => marker.test(lines[i]))) { cutAt = i; break; }
  }
  const kept = lines.slice(0, cutAt);
  // Remove a standalone all-caps organisation footer immediately before a quoted reply header.
  if (cutAt < lines.length) {
    let previous = kept.length - 1;
    while (previous >= 0 && !kept[previous].trim()) previous--;
    if (previous >= 0 && /^[A-ZÀ-ÖØ-Þ0-9 &'’().-]{3,60}$/.test(kept[previous].trim())) kept.splice(previous);
  }
  while (kept.length && !kept[kept.length - 1].trim()) kept.pop();
  return kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function stripQuotedHtml(html: string) {
  return html
    .replace(/<blockquote\b[^>]*>[\s\S]*?<\/blockquote\s*>/gi, "")
    .replace(/<div\b[^>]*(?:class\s*=\s*["'][^"']*(?:gmail_quote|yahoo_quoted|protonmail_quote)[^"']*["']|id\s*=\s*["']divRplyFwdMsg["'])[^>]*>[\s\S]*$/gi, "")
    .replace(/<div\b[^>]*class\s*=\s*["'][^"']*gmail_attr[^"']*["'][^>]*>[\s\S]*$/gi, "")
    .replace(/(?:<br\s*\/?\s*>|<\/p\s*>|<\/div\s*>|<\/td\s*>|<\/tr\s*>|<\/li\s*>|<\/span\s*>|<\/font\s*>|<\/a\s*>|<\/strong\s*>|<\/b\s*>|<\/i\s*>|<\/u\s*>|<\/small\s*>|<\/section\s*>|<\/table\s*>|<\/tbody\s*>|<\/html\s*>)[^<]*?(?:Gesendet mit der GMX Mail App|Sent from my (?:iPhone|iPad|Android|Samsung Galaxy)|Envoyé depuis mon (?:iPhone|iPad|Android)|Get Outlook for (?:iOS|Android)|Sent from Yahoo Mail)[\s\S]*$/i, "");
}
function safeEmailHtml(html: string, text: string) {
  if (!html) return "<p>" + escapeHtml(text).replace(/\r?\n/g, "<br>") + "</p>";
  return html
    .replace(/<(script|style|iframe|object|embed|form|svg|math)[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "")
    .slice(0, 18000);
}

async function notifyPlatformConversation(eventKey: string, title: string, body: string, actionUrl: string) {
  const [{ data: roles }, { data: staff }] = await Promise.all([
    db.from("user_roles").select("user_id,role").in("role", ["admin", "support"]),
    db.from("platform_staff").select("user_id,department,departments,permissions").eq("active", true),
  ]);
  const recipients = new Set<string>((roles || []).map((row: any) => row.user_id).filter(Boolean));
  for (const member of staff || []) {
    if (member.user_id && (
      member.department === "support" ||
      (Array.isArray(member.departments) && member.departments.includes("support")) ||
      (Array.isArray(member.permissions) && (member.permissions.includes("support.manage") || member.permissions.includes("email.manage")))
    )) recipients.add(member.user_id);
  }
  if (!recipients.size) return;
  const ids = [...recipients];
  const { data: preferences } = await db.from("platform_notification_preferences")
    .select("user_id,in_app_enabled").in("user_id", ids);
  const disabled = new Set((preferences || []).filter((row: any) => row.in_app_enabled === false).map((row: any) => row.user_id));
  const enabled = ids.filter((id) => !disabled.has(id));
  if (!enabled.length) return;
  const { error } = await db.from("platform_notifications").insert(enabled.map((userId) => ({
    user_id: userId,
    event_key: eventKey,
    title: title.slice(0, 140),
    body: body.slice(0, 400),
    action_url: actionUrl,
  })));
  if (error) console.error("[resend-inbound] platform notification insert failed", eventKey, error.message);
}

export const Route = createFileRoute("/api/webhooks/resend-inbound")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const rawBody = await request.text();
        const apiKey = process.env.RESEND_API_KEY;
        const { data: webhookConfig } = await db.from("resend_webhook_config").select("signing_secret").eq("id", 1).maybeSingle();
        const secret = webhookConfig?.signing_secret;
        if (!secret || !apiKey) return Response.json({ error: "Webhook not configured" }, { status: 503 });
        if (!(await verifySignature(rawBody, request, secret))) return Response.json({ error: "Invalid signature" }, { status: 401 });

        let event: { type?: string; data?: { email_id?: string; from?: string; to?: string[]; subject?: string } };
        try { event = JSON.parse(rawBody); } catch { return Response.json({ error: "Invalid payload" }, { status: 400 }); }
        if (event.type !== "email.received") return Response.json({ ok: true, ignored: true });

        const emailId = event.data?.email_id;
        if (!emailId) return Response.json({ error: "Missing email id" }, { status: 400 });
        const receivedResponse = await fetch("https://api.resend.com/emails/receiving/" + encodeURIComponent(emailId), {
          headers: { Authorization: "Bearer " + apiKey },
        });
        if (!receivedResponse.ok) return Response.json({ error: "Unable to retrieve received email" }, { status: 502 });
        const received = await receivedResponse.json() as { from?: string; to?: string[] | string; subject?: string; html?: string | null; text?: string | null; id?: string; attachments?: Array<{id:string;filename?:string;content_type?:string;size?:number}> };
        const recipients = (Array.isArray(received.to) ? received.to : received.to ? [received.to] : event.data?.to || []).map((v) => String(v).toLowerCase());
        const target = recipients.map((v) => v.match(/^support\+([0-9a-f-]{36})@eloogo\.app$/i)).find(Boolean);
        const businessTarget = recipients.map((v) => v.match(/^business-support\+([0-9a-f-]{36})@eloogo\.app$/i)).find(Boolean);
        const customerTarget = recipients.map((v) => v.match(/^customer\+([0-9a-f-]{36})@eloogo\.app$/i)).find(Boolean);
        const platformTarget = recipients.map((v) => v.match(/^platform\+([0-9a-f-]{36})@eloogo\.app$/i)).find(Boolean);
        if (!target && !businessTarget && !customerTarget && !platformTarget) return Response.json({ ok: true, ignored: true });
        const contactId = target?.[1] || "";
        const sender = String(received.from || event.data?.from || "").replace(/^.*<([^>]+)>.*$/, "$1").trim().toLowerCase();
        if (!sender || sender.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender)) return Response.json({ ok: true, ignored: true });

        if (platformTarget) {
          const conversationId = platformTarget[1];
          const { data: conversation, error: lookupError } = await db.from("platform_customer_email_conversations").select("id,customer_name,customer_email").eq("id", conversationId).maybeSingle();
          if (lookupError) return Response.json({ error: "Platform conversation lookup failed" }, { status: 500 });
          if (!conversation || String(conversation.customer_email || "").trim().toLowerCase() !== sender) return Response.json({ ok: true, ignored: true });
          const { data: duplicate } = await db.from("platform_customer_email_messages").select("id").eq("resend_email_id", emailId).maybeSingle();
          if (duplicate) return Response.json({ ok: true, duplicate: true });
          const rawText = String(received.text || "");
          const rawHtml = stripQuotedHtml(String(received.html || ""));
          let textBody = stripQuotedReply(rawText || rawHtml.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<\/(p|div|li)\s*>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " "));
          let attachments:any[]=[];
          try { attachments=await storeInboundEmailAttachments(emailId,"platform","eloogo",conversation.id); }
          catch(error) { console.error("[resend-inbound] platform attachment persistence failed",error); return Response.json({error:"Unable to store email attachments; retry delivery"},{status:502}); }
          if (!textBody.trim() && !attachments.length) return Response.json({ ok: true, ignored: true });
          if (!textBody.trim()) textBody="Le client a envoyé "+attachments.length+" pièce(s) jointe(s).";
          const htmlBody = safeEmailHtml(rawHtml, textBody).slice(0, 18000);
          const { error: insertError } = await db.from("platform_customer_email_messages").insert({ conversation_id: conversation.id, sender_id: null, sender_type: "customer", sender_name: conversation.customer_name || sender, sender_avatar_url: null, body_html: htmlBody, body_text: textBody, attachments, delivery_status: "received", resend_email_id: emailId });
          if (insertError) return Response.json({ error: "Unable to save platform customer reply" }, { status: 500 });
          await db.from("platform_customer_email_conversations").update({ last_message_at: new Date().toISOString(), last_message_preview: textBody.slice(0, 240), updated_at: new Date().toISOString(), status: "open" }).eq("id", conversation.id);
          await notifyPlatformConversation(
            "platform.email.reply",
            "Nouvelle réponse à un e-mail externe",
            (conversation.customer_name || sender) + " : " + textBody.replace(/\s+/g, " ").slice(0, 160),
            "/admin?section=outreach&conversation=" + conversation.id,
          );
          return Response.json({ ok: true, notificationQueued: true });
        }

        if (customerTarget) {
          const conversationId = customerTarget[1];
          const { data: conversation, error: conversationError } = await db.from("tenant_customer_email_conversations")
            .select("id,tenant_id,customer_name,customer_email,subject").eq("id", conversationId).maybeSingle();
          if (conversationError) return Response.json({ error: "Customer conversation lookup failed" }, { status: 500 });
          if (!conversation || String(conversation.customer_email || "").trim().toLowerCase() !== sender) return Response.json({ ok: true, ignored: true });
          const { data: duplicate } = await db.from("tenant_customer_email_messages").select("id").eq("resend_email_id", emailId).maybeSingle();
          if (duplicate) return Response.json({ ok: true, duplicate: true });
          const rawText = String(received.text || "");
          const rawHtml = stripQuotedHtml(String(received.html || ""));
          let textBody = stripQuotedReply(rawText || rawHtml.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<\/(p|div|li)\s*>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " "));
          let attachments:any[]=[];
          try { attachments=await storeInboundEmailAttachments(emailId,"tenant",conversation.tenant_id,conversation.id); }
          catch(error) { console.error("[resend-inbound] tenant attachment persistence failed",error); return Response.json({error:"Unable to store email attachments; retry delivery"},{status:502}); }
          if (!textBody.replace(/[\s\u00a0\u200B-\u200D\uFEFF]/g, "") && !attachments.length) return Response.json({ ok: true, ignored: true, reason: "empty-after-quote-removal" });
          if (!textBody.trim()) textBody="Le client a envoyé "+attachments.length+" pièce(s) jointe(s).";
          const htmlBody = safeEmailHtml(rawHtml, textBody).slice(0, 18000);
          const { error: insertError } = await db.from("tenant_customer_email_messages").insert({
            conversation_id: conversation.id, tenant_id: conversation.tenant_id, sender_id: null,
            sender_type: "customer", sender_name: conversation.customer_name || sender, sender_avatar_url: null,
            body_html: htmlBody, body_text: textBody, attachments, delivery_status: "received", resend_email_id: emailId
          });
          if (insertError) return Response.json({ error: "Unable to save customer reply" }, { status: 500 });
          await db.from("tenant_customer_email_conversations").update({
            last_message_at: new Date().toISOString(), last_message_preview: textBody.slice(0, 240), updated_at: new Date().toISOString(), status: "open"
          }).eq("id", conversation.id).eq("tenant_id", conversation.tenant_id);

          // Queue a phone push notification for the business owner and its team.
          // The shared dispatcher respects each user's notification_preferences.push_enabled
          // and only sends to devices that have an active browser push subscription.
          const { data: tenant } = await db.from("tenants").select("id,name,slug,created_by").eq("id", conversation.tenant_id).maybeSingle();
          if (tenant) {
            const recipientIds = new Set<string>();
            if (tenant.created_by) recipientIds.add(tenant.created_by);
            const { data: members } = await db.from("tenant_members").select("user_id").eq("tenant_id", tenant.id);
            for (const member of members || []) if (member.user_id) recipientIds.add(member.user_id);
            if (recipientIds.size) {
              const preview = textBody.replace(/\s+/g, " ").slice(0, 150);
              await db.from("notifications").insert([...recipientIds].map((userId) => ({
                tenant_id: tenant.id,
                user_id: userId,
                event_key: "message.customer_email_reply",
                title: "Nouvelle réponse d’un client par e-mail",
                body: (conversation.customer_name || sender) + " : " + preview,
                action_url: "/app/" + String(tenant.slug || "") + "/customer-email?conversation=" + conversation.id,
                entity_type: "tenant_customer_email_conversation",
                entity_id: conversation.id,
              })));
            }
          }
          return Response.json({ ok: true, notificationQueued: true });
        }

        if (businessTarget) {
          const conversationId = businessTarget[1];
          const { data: conversation, error: conversationError } = await db.from("eloogo_support_conversations")
            .select("id,tenant_id,created_by,subject").eq("id", conversationId).maybeSingle();
          if (conversationError) return Response.json({ error: "Conversation lookup failed" }, { status: 500 });
          if (!conversation) return Response.json({ ok: true, ignored: true });
          const { data: tenant, error: tenantError } = await db.from("tenants").select("id,email,created_by").eq("id", conversation.tenant_id).maybeSingle();
          if (tenantError || !tenant) return Response.json({ error: "Tenant lookup failed" }, { status: 500 });
          let expectedEmail = String(tenant.email || "").trim().toLowerCase();
          let senderUserId = "";
          if (tenant.created_by) {
            const { data: owner } = await db.auth.admin.getUserById(tenant.created_by);
            if (owner.user?.email?.trim().toLowerCase() === sender) { expectedEmail = sender; senderUserId = owner.user.id; }
          }
          if (!senderUserId && tenant.created_by && expectedEmail === sender) senderUserId = tenant.created_by;
          if (!senderUserId) {
            const { data: members } = await db.from("tenant_members").select("user_id,role").eq("tenant_id", tenant.id).in("role", ["owner","admin","proprietaire","administrateur"]).limit(20);
            for (const member of members || []) {
              const { data: account } = await db.auth.admin.getUserById(member.user_id);
              if (account.user?.email?.trim().toLowerCase() === sender) { senderUserId = member.user_id; break; }
            }
          }
          if (expectedEmail !== sender && !senderUserId) return Response.json({ ok: true, ignored: true });
          if (!senderUserId) return Response.json({ ok: true, ignored: true });
          const marker = "<!--resend-inbound-id:" + emailId.replace(/[^a-zA-Z0-9_-]/g, "") + "-->";
          const { data: duplicate } = await db.from("eloogo_support_messages").select("id").eq("conversation_id", conversationId).like("body", "%" + marker + "%").limit(1).maybeSingle();
          if (duplicate) return Response.json({ ok: true, duplicate: true });
          const rawText = String(received.text || "");
          const rawHtml = stripQuotedHtml(String(received.html || ""));
          const textBody = stripQuotedReply(rawText || rawHtml.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<\/(p|div|li)\s*>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " "));
          const htmlBody = safeEmailHtml(rawHtml, textBody).slice(0, 18000);
          if (!textBody.replace(/[\s\u00a0\u200B-\u200D\uFEFF]/g, "")) return Response.json({ ok: true, ignored: true, reason: "empty-after-quote-removal" });
          const { error: insertError } = await db.from("eloogo_support_messages").insert({
            conversation_id: conversationId, tenant_id: tenant.id, sender_id: senderUserId, sender_type: "business",
            body: "[[ELOOGO_HTML_V1]]:" + marker + htmlBody,
          });
          if (insertError) return Response.json({ error: "Unable to save support reply" }, { status: 500 });
          await db.from("eloogo_support_conversations").update({
            last_message_at: new Date().toISOString(), last_message_preview: textBody.slice(0, 240), updated_at: new Date().toISOString(), status: "open"
          }).eq("id", conversationId);
          return Response.json({ ok: true });
        }

        const { data: contact, error: contactError } = await db.from("contact_messages").select("id,email,name").eq("id", contactId).maybeSingle();
        if (contactError) return Response.json({ error: "Database lookup failed" }, { status: 500 });
        if (!contact || String(contact.email).trim().toLowerCase() !== sender) return Response.json({ ok: true, ignored: true });

        const rawText = String(received.text || "");
        const rawHtml = stripQuotedHtml(String(received.html || ""));
        const textBody = stripQuotedReply(rawText || rawHtml.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<\/(p|div|li)\s*>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " "));
        const htmlBody = safeEmailHtml(rawHtml, textBody).slice(0, 18000);
        if (!textBody.replace(/[\s\u00a0\u200B-\u200D\uFEFF]/g, "")) return Response.json({ ok: true, ignored: true, reason: "empty-after-quote-removal" });

        const { data: existing } = await db.from("contact_message_replies").select("id").eq("resend_email_id", emailId).maybeSingle();
        if (existing) return Response.json({ ok: true, duplicate: true });

        const { error: insertError } = await db.from("contact_message_replies").insert({
          contact_message_id: contact.id,
          author_id: null,
          body_html: htmlBody,
          body_text: textBody,
          author_name: contact.name || "Visiteur",
          author_avatar_url: null,
          resend_email_id: emailId,
          delivery_status: "received",
        });
        if (insertError) return Response.json({ error: "Unable to save reply" }, { status: 500 });
        await db.from("contact_messages").update({ handled: false }).eq("id", contact.id);
        await notifyPlatformConversation(
          "platform.contact.reply",
          "Nouvelle réponse au formulaire de contact",
          (contact.name || sender) + " : " + textBody.replace(/\s+/g, " ").slice(0, 160),
          "/admin?section=contact-forms&contact=" + contact.id,
        );
        return Response.json({ ok: true, notificationQueued: true });
      },
    },
  },
});

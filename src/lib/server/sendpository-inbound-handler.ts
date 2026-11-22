import PostalMime from "postal-mime";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { resolvePlatformEmailMailbox } from "@/lib/platform-email-mailboxes";

function constantTimeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function notifyPlatformEmailRecipients(conversationId: string, senderName: string, subject: string, department: string, mailboxView: boolean) {
  const [{ data: admins }, { data: staff }] = await Promise.all([
    db.from("user_roles").select("user_id").eq("role", "admin"),
    department === "security"
      ? Promise.resolve({ data: [] as any[] })
      : db.from("platform_staff").select("user_id,department,departments,permissions").eq("active", true),
  ]);
  const recipients = new Map<string, "admin" | "support">();
  for (const row of admins || []) if (row.user_id) recipients.set(row.user_id, "admin");
  for (const row of staff || []) {
    const canSupport = row.department === "support" || row.department === "product" || row.departments?.includes("support") || row.departments?.includes("product") || row.permissions?.includes("support.manage");
    if (canSupport && row.user_id && !recipients.has(row.user_id)) recipients.set(row.user_id, "support");
  }
  if (!recipients.size) return false;
  const section = mailboxView ? "mailboxes" : "outreach";
  const supportSection = mailboxView ? "mailboxes" : "emails";
  const body = (senderName + " · " + subject).replace(/[\r\n]+/g, " ").slice(0, 240);
  const rows = [...recipients.entries()].map(([userId, role]) => ({
    user_id: userId,
    event_key: "platform.email.reply",
    title: "Nouvel e-mail reçu",
    body,
    action_url: role === "admin"
      ? "/admin?section=" + section + "&conversation=" + conversationId
      : "/support?section=" + supportSection + "&emailConversation=" + conversationId,
  }));
  const { data: existing, error: lookupError } = await db.from("platform_notifications")
    .select("user_id,action_url")
    .eq("event_key", "platform.email.reply")
    .in("user_id", rows.map((row) => row.user_id))
    .in("action_url", rows.map((row) => row.action_url));
  if (lookupError) {
    console.error("[sendpository-inbound] platform email notification lookup failed", { error: lookupError.message, mailboxView, department });
    return false;
  }
  const existingKeys = new Set((existing || []).map((row) => row.user_id + "|" + row.action_url));
  const pendingRows = rows.filter((row) => !existingKeys.has(row.user_id + "|" + row.action_url));
  if (!pendingRows.length) return true;
  const { error } = await db.from("platform_notifications").insert(pendingRows);
  if (error) {
    console.error("[sendpository-inbound] platform email notification insert failed", { error: error.message, mailboxView, department });
    return false;
  }
  return true;
}

async function notifyTenantCustomerEmailRecipients(
  tenantId: string,
  conversationId: string,
  messageId: string,
  senderName: string,
  previewText: string,
) {
  const { data: tenant, error: tenantError } = await db.from("tenants")
    .select("id,slug,created_by").eq("id", tenantId).maybeSingle();
  if (tenantError || !tenant) {
    console.error("[sendpository-inbound] tenant reply notification tenant lookup failed", { tenantId, error: tenantError?.message });
    return false;
  }

  const { data: members, error: membersError } = await db.from("tenant_members")
    .select("user_id").eq("tenant_id", tenantId);
  if (membersError) {
    console.error("[sendpository-inbound] tenant reply notification member lookup failed", { tenantId, error: membersError.message });
    return false;
  }

  const recipientIds = new Set<string>();
  if (tenant.created_by) recipientIds.add(tenant.created_by);
  for (const member of members || []) if (member.user_id) recipientIds.add(member.user_id);
  if (!recipientIds.size) return true;

  const userIds = [...recipientIds];
  const { data: existing, error: lookupError } = await db.from("notifications")
    .select("user_id")
    .eq("tenant_id", tenantId)
    .eq("event_key", "message.customer_email_reply")
    .eq("entity_type", "tenant_customer_email_message")
    .eq("entity_id", messageId)
    .in("user_id", userIds);
  if (lookupError) {
    console.error("[sendpository-inbound] tenant reply notification dedupe lookup failed", { tenantId, messageId, error: lookupError.message });
    return false;
  }

  const alreadyNotified = new Set((existing || []).map((row) => row.user_id));
  const preview = previewText.replace(/\s+/g, " ").trim().slice(0, 150);
  const notificationBody = ((senderName || "Client") + " : " + preview).slice(0, 400);
  const rows = userIds.filter((userId) => !alreadyNotified.has(userId)).map((userId) => ({
    tenant_id: tenantId,
    user_id: userId,
    event_key: "message.customer_email_reply",
    title: "Nouvelle réponse d’un client par e-mail",
    body: notificationBody,
    action_url: "/app/" + String(tenant.slug || "") + "/customer-email?conversation=" + conversationId,
    entity_type: "tenant_customer_email_message",
    entity_id: messageId,
  }));
  if (!rows.length) return true;

  const { error: insertError } = await db.from("notifications").insert(rows);
  if (insertError) {
    console.error("[sendpository-inbound] tenant reply notification insert failed", { tenantId, messageId, error: insertError.message });
    return false;
  }
  return true;
}

async function storeParsedInboundEmailAttachments(files: any[], emailId: string, scope: "platform" | "tenant", ownerId: string, conversationId: string) {
  const BUCKET = "email-attachments";
  const MAX_FILE_BYTES = 15 * 1024 * 1024;
  const MAX_TOTAL_BYTES = 25 * 1024 * 1024;
  const SAFE_MIME = /^(image\/(png|jpeg|gif|webp|avif)|application\/(pdf|msword|octet-stream|vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet|presentationml\.presentation)|vnd\.ms-excel|vnd\.ms-powerpoint|vnd\.oasis\.opendocument\.(text|spreadsheet|presentation)|zip|rtf|json|xml|x-7z-compressed|x-rar-compressed|gzip|x-tar)|text\/(plain|csv)|audio\/(mpeg|mp4|wav|ogg)|video\/(mp4|webm))$/i;
  const safeName = (value: string) => value.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120) || "piece-jointe";
  const stored: any[] = [];
  let total = 0;
  for (let index = 0; index < (files || []).length; index++) {
    const file = files[index];
    const mime = String(file.mimeType || "application/octet-stream").split(";")[0].trim().toLowerCase();
    const bytes = file.content instanceof Uint8Array ? file.content : file.content instanceof ArrayBuffer ? new Uint8Array(file.content) : null;
    if (!bytes || !bytes.length || bytes.length > MAX_FILE_BYTES || total + bytes.length > MAX_TOTAL_BYTES || !SAFE_MIME.test(mime)) continue;
    const filename = safeName(String(file.filename || ("attachment-" + (index + 1))));
    const stableId = crypto.randomUUID();
    const path = scope + "/" + ownerId + "/" + conversationId + "/" + stableId + "-" + filename;
    const { error } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: mime, upsert: false });
    if (error) {
      // An inline signature image or one rejected by storage must never cause the
      // customer's entire email reply to be rejected. Keep the text and other files.
      console.warn("[sendpository-inbound] attachment skipped; preserving email body", {
        emailId,
        scope,
        mime,
        size: bytes.length,
        errorCode: (error as any).statusCode || (error as any).status || "storage_error",
      });
      continue;
    }
    total += bytes.length;
    stored.push({ id: stableId, filename: String(file.filename || filename).slice(0, 180), content_type: mime, size: bytes.length, storage_path: path, is_image: mime.startsWith("image/") });
  }
  return stored;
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

export async function handleSendpositoryInboundRequest(request: Request) {
        const rawBody = new Uint8Array(await request.arrayBuffer());
        const secret = process.env.SENDPOSITORY_WEBHOOK_SECRET || "";
        const suppliedSecret = request.headers.get("x-sendpository-inbound-secret") || "";
        if (!secret || !constantTimeEqual(secret, suppliedSecret)) return Response.json({ error: "Unauthorized inbound email" }, { status: 401 });
        if (!rawBody.length || rawBody.length > 30 * 1024 * 1024) return Response.json({ error: "Invalid message size" }, { status: 413 });
        let parsed: any;
        try {
          if ((request.headers.get("content-type") || "").includes("application/json")) {
            const payload = JSON.parse(new TextDecoder().decode(rawBody));
            const attachments = Array.isArray(payload.attachments) ? payload.attachments.map((file: any) => {
              const encoded = file.content ?? file.content_base64 ?? file.contentBase64 ?? file.base64;
              let content: Uint8Array | ArrayBuffer | null = null;
              if (encoded instanceof Uint8Array || encoded instanceof ArrayBuffer) content = encoded;
              else if (typeof encoded === "string" && encoded && !/^https?:\\/\\//i.test(encoded)) {
                const base64 = encoded.replace(/^data:[^,]+,/, "").replace(/\\s/g, "");
                try { content = Uint8Array.from(atob(base64), c => c.charCodeAt(0)); } catch { content = null; }
              }
              return {
                filename: file.filename || file.name || "attachment",
                mimeType: file.content_type || file.contentType || file.mime_type || file.mimeType || "application/octet-stream",
                content,
              };
            }) : [];
            parsed = {
              messageId: payload.messageId || payload.message_id || payload.id,
              from: payload.from,
              to: Array.isArray(payload.to) ? payload.to : payload.to ? [payload.to] : [],
              received_for: Array.isArray(payload.received_for) ? payload.received_for : payload.received_for ? [payload.received_for] : [],
              cc: Array.isArray(payload.cc) ? payload.cc : payload.cc ? [payload.cc] : [],
              subject: payload.subject,
              html: payload.html || "",
              text: payload.text || "",
              attachments,
            };
          } else {
            parsed = await new PostalMime().parse(rawBody);
          }
        } catch (error) { console.error("[sendpository-inbound] message parse failed", error); return Response.json({ error: "Invalid inbound message" }, { status: 400 }); }
        const envelopeTo = (request.headers.get("x-eloogo-envelope-to") || "").trim().toLowerCase();
        const envelopeFrom = (request.headers.get("x-eloogo-envelope-from") || "").trim().toLowerCase();
        const originalMessageId = String(parsed.messageId || "").trim();
        const emailId = originalMessageId
          ? originalMessageId.replace(/[<>\s]/g, "").slice(0, 998)
          : "sha256-" + Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", rawBody)), (byte) => byte.toString(16).padStart(2, "0")).join("");
        const formatAddress = (value: any): string => {
          if (!value) return "";
          if (Array.isArray(value)) return value.map(formatAddress).filter(Boolean).join(", ");
          if (typeof value === "string") return value;
          return value.address ? (value.name ? value.name + " <" + value.address + ">" : value.address) : "";
        };
        const received = {
          from: formatAddress(parsed.from) || envelopeFrom,
          to: [...(Array.isArray(parsed.to) ? parsed.to : parsed.to ? [parsed.to] : []).map((x: any) => x.address || formatAddress(x)), ...(envelopeTo ? [envelopeTo] : [])],
          received_for: (Array.isArray(parsed.received_for) ? parsed.received_for : parsed.received_for ? [parsed.received_for] : []).map((x: any) => x.address || formatAddress(x)).filter(Boolean),
          cc: (Array.isArray(parsed.cc) ? parsed.cc : parsed.cc ? [parsed.cc] : []).map((x: any) => x.address || formatAddress(x)),
          subject: parsed.subject || "Message reçu",
          html: typeof parsed.html === "string" ? parsed.html : "",
          text: typeof parsed.text === "string" ? parsed.text : "",
          attachments: Array.isArray(parsed.attachments) ? parsed.attachments : [],
        };
        const event = { data: { from: received.from, to: received.to, received_for: [...received.received_for, ...(envelopeTo ? [envelopeTo] : [])], cc: received.cc } };
        const recipientCandidates = [
          ...(Array.isArray(received.to) ? received.to : received.to ? [received.to] : []),
          ...(Array.isArray(event.data?.to) ? event.data.to : []),
          ...(Array.isArray(event.data?.received_for) ? event.data.received_for : []),
        ];
        const recipients = [...new Set(recipientCandidates.map((v) => String(v).trim().toLowerCase()).filter(Boolean))];
        const target = recipients.map((v) => v.match(/^support\+([0-9a-f-]{36})@(?:sp\.)?eloogo\.app$/i)).find(Boolean);
        const businessTarget = recipients.map((v) => v.match(/^business-support\+([0-9a-f-]{36})@(?:sp\.)?eloogo\.app$/i)).find(Boolean);
        const customerTarget = recipients.map((v) => v.match(/^(?:customer|client)\+([0-9a-f-]{36})@(?:sp\.)?eloogo\.app$/i)).find(Boolean);
        const platformTarget = recipients.map((v) => v.match(/^platform\+([0-9a-f-]{36})@(?:sp\.)?eloogo\.app$/i)).find(Boolean);
        const mailboxTarget = resolvePlatformEmailMailbox(recipients);
        if (!target && !businessTarget && !customerTarget && !platformTarget && !mailboxTarget) return Response.json({ ok: true, ignored: true });
        const contactId = target?.[1] || "";
        const sender = String(received.from || event.data?.from || "").replace(/^.*<([^>]+)>.*$/, "$1").trim().toLowerCase();
        if (!sender || sender.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender)) return Response.json({ ok: true, ignored: true });

        if (platformTarget) {
          const conversationId = platformTarget[1];
          const { data: conversation, error: lookupError } = await db.from("platform_customer_email_conversations").select("id,customer_name,customer_email,subject,department").eq("id", conversationId).maybeSingle();
          if (lookupError) return Response.json({ error: "Platform conversation lookup failed" }, { status: 500 });
          if (!conversation) {
            console.warn("[sendpository-inbound] platform conversation not found", { emailId, conversationId });
            return Response.json({ ok: true, ignored: true, reason: "platform-conversation-not-found" });
          }
          const primaryEmail = String(conversation.customer_email || "").trim().toLowerCase();
          const ccRecipients = [...(Array.isArray(received.cc) ? received.cc : []), ...(Array.isArray(event.data?.cc) ? event.data.cc : [])].map((value) => String(value).trim().toLowerCase());
          const senderDomain = sender.split("@")[1] || "";
          const primaryDomain = primaryEmail.split("@")[1] || "";
          // Some organizations reply from an employee mailbox while keeping the original
          // contact address copied. Accept that delegate only when the original address
          // is explicitly present in CC and both addresses belong to the same domain.
          const authorizedDelegate = Boolean(primaryEmail && ccRecipients.includes(primaryEmail) && senderDomain && senderDomain === primaryDomain);
          if (primaryEmail !== sender && !authorizedDelegate) {
            console.warn("[sendpository-inbound] platform reply sender not authorized", { emailId, conversationId, sender, primaryEmail, ccRecipients });
            return Response.json({ ok: true, ignored: true, reason: "platform-sender-not-authorized" });
          }
          const { data: duplicate } = await db.from("platform_customer_email_messages").select("id").eq("provider_message_id", emailId).maybeSingle();
          if (duplicate) {
            const notificationQueued = await notifyPlatformEmailRecipients(conversation.id, conversation.customer_name || sender, conversation.subject || "Réponse reçue", conversation.department || "support", false);
            return Response.json({ ok: true, duplicate: true, notificationQueued });
          }
          const rawText = String(received.text || "");
          const rawHtml = stripQuotedHtml(String(received.html || ""));
          let textBody = stripQuotedReply(rawText || rawHtml.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<\/(p|div|li)\s*>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " "));
          // Keep both message body fields within the database 18,000-character constraint.
          textBody = textBody.slice(0, 18000);
          let attachments:any[]=[];
          try { attachments=await storeParsedInboundEmailAttachments(received.attachments, emailId,"platform","eloogo",conversation.id); }
          catch(error) { console.error("[sendpository-inbound] platform attachment processing failed; preserving email body", error); }
          if (!textBody.trim() && !attachments.length) return Response.json({ ok: true, ignored: true });
          if (!textBody.trim()) textBody="Le client a envoyé "+attachments.length+" pièce(s) jointe(s).";
          const htmlBody = safeEmailHtml(rawHtml, textBody).slice(0, 18000);
          const { error: insertError } = await db.from("platform_customer_email_messages").insert({ conversation_id: conversation.id, sender_id: null, sender_type: "customer", sender_name: conversation.customer_name || sender, sender_avatar_url: null, body_html: htmlBody, body_text: textBody, attachments, delivery_status: "received", provider_message_id: emailId });
          if (insertError) {
            if (insertError.code === "23505") return Response.json({ ok: true, duplicate: true });
            console.error("[sendpository-inbound] platform customer reply insert failed", {
              emailId,
              conversationId,
              code: insertError.code || "unknown",
              message: String(insertError.message || "Database insert failed").slice(0, 240),
            });
            return Response.json({ error: "Unable to save platform customer reply" }, { status: 500 });
          }
          await db.from("platform_customer_email_conversations").update({ last_message_at: new Date().toISOString(), last_message_preview: textBody.slice(0, 240), updated_at: new Date().toISOString(), status: "open" }).eq("id", conversation.id);
          const notificationQueued = await notifyPlatformEmailRecipients(conversation.id, conversation.customer_name || sender, conversation.subject || "Réponse reçue", conversation.department || "support", false);
          return Response.json({ ok: true, notificationQueued });
        }

        if (mailboxTarget) {
          const { data: duplicate } = await db.from("platform_customer_email_messages").select("id,conversation_id").eq("provider_message_id", emailId).maybeSingle();
          if (duplicate) {
            const { data: existingConversation } = duplicate.conversation_id
              ? await db.from("platform_customer_email_conversations").select("id,customer_name,subject,department").eq("id", duplicate.conversation_id).maybeSingle()
              : { data: null };
            const notificationQueued = existingConversation
              ? await notifyPlatformEmailRecipients(existingConversation.id, existingConversation.customer_name || sender, existingConversation.subject || "Message reçu", existingConversation.department || mailboxTarget.department, true)
              : false;
            return Response.json({ ok: true, duplicate: true, notificationQueued });
          }
          const rawText = String(received.text || "");
          const rawHtml = stripQuotedHtml(String(received.html || ""));
          let textBody = stripQuotedReply(rawText || rawHtml.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<\/(p|div|li)\s*>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " "));
          textBody = textBody.slice(0, 18000);
          const senderNameMatch = String(received.from || "").match(/^\s*"?([^"<]+?)"?\s*<[^>]+>\s*$/);
          const senderName = (senderNameMatch?.[1]?.trim().replace(/^["']|["']$/g, "") || sender.split("@")[0] || "Client").slice(0, 120);
          const now = new Date().toISOString();
          let attachments: any[] = [];
          const subject = String(received.subject || "Message reçu").replace(/[\r\n]/g, " ").trim().slice(0, 180) || "Message reçu";
          const { data: conversation, error: conversationError } = await db.from("platform_customer_email_conversations").insert({
            customer_name: senderName,
            customer_email: sender,
            subject,
            created_by: null,
            mailbox_address: mailboxTarget.address,
            department: mailboxTarget.department,
            conversation_type: "mailbox",
            status: "open",
            last_message_at: now,
            last_message_preview: textBody.slice(0, 240) || "Pièce jointe reçue",
            updated_at: now,
          }).select("id,customer_name,customer_email,subject").single();
          if (conversationError || !conversation) {
            console.error("[sendpository-inbound] mailbox conversation creation failed", { emailId, mailbox: mailboxTarget.address, error: conversationError?.message });
            return Response.json({ error: "Unable to create mailbox conversation" }, { status: 500 });
          }
          try {
            attachments = await storeParsedInboundEmailAttachments(received.attachments, emailId, "platform", "eloogo", conversation.id);
          } catch (error) {
            await db.from("platform_customer_email_conversations").delete().eq("id", conversation.id);
            console.error("[sendpository-inbound] mailbox attachment persistence failed", error);
            return Response.json({ error: "Unable to store email attachments; retry delivery" }, { status: 502 });
          }
          if (!textBody.trim() && !attachments.length) {
            await db.from("platform_customer_email_conversations").delete().eq("id", conversation.id);
            return Response.json({ ok: true, ignored: true, reason: "empty-message" });
          }
          if (!textBody.trim()) textBody = "Le client a envoyé " + attachments.length + " pièce(s) jointe(s).";
          const htmlBody = safeEmailHtml(rawHtml, textBody).slice(0, 18000);
          const { error: insertError } = await db.from("platform_customer_email_messages").insert({
            conversation_id: conversation.id,
            sender_id: null,
            sender_type: "customer",
            sender_name: senderName,
            sender_avatar_url: null,
            body_html: htmlBody,
            body_text: textBody,
            attachments,
            delivery_status: "received",
            provider_message_id: emailId,
          });
          if (insertError) {
            await db.from("platform_customer_email_conversations").delete().eq("id", conversation.id);
            console.error("[sendpository-inbound] mailbox message persistence failed", { emailId, error: insertError.message });
            return Response.json({ error: "Unable to save inbound mailbox email" }, { status: 500 });
          }
          const notificationQueued = await notifyPlatformEmailRecipients(conversation.id, senderName, subject, mailboxTarget.department, true);
          return Response.json({ ok: true, mailbox: mailboxTarget.address, conversationId: conversation.id, notificationQueued });
        }

        if (customerTarget) {
          const conversationId = customerTarget[1];
          const { data: conversation, error: conversationError } = await db.from("tenant_customer_email_conversations")
            .select("id,tenant_id,customer_name,customer_email,subject").eq("id", conversationId).maybeSingle();
          if (conversationError) return Response.json({ error: "Customer conversation lookup failed" }, { status: 500 });
          if (!conversation) return Response.json({ ok: true, ignored: true, reason: "customer-conversation-not-found" });
          const primaryEmail = String(conversation.customer_email || "").trim().toLowerCase();
          const ccRecipients = [...(Array.isArray(received.cc) ? received.cc : []), ...(Array.isArray(event.data?.cc) ? event.data.cc : [])].map((value) => String(value).trim().toLowerCase());
          const senderDomain = sender.split("@")[1] || "";
          const primaryDomain = primaryEmail.split("@")[1] || "";
          const authorizedDelegate = Boolean(primaryEmail && ccRecipients.includes(primaryEmail) && senderDomain && senderDomain === primaryDomain);
          if (primaryEmail !== sender && !authorizedDelegate) {
            console.warn("[sendpository-inbound] customer reply sender not authorized", { emailId, conversationId, sender, primaryEmail, ccRecipients });
            return Response.json({ ok: true, ignored: true, reason: "customer-sender-not-authorized" });
          }
          const { data: duplicate } = await db.from("tenant_customer_email_messages")
            .select("id,body_text").eq("provider_message_id", emailId).maybeSingle();
          if (duplicate) {
            const preview = String(duplicate.body_text || "").replace(/\s+/g, " ").slice(0, 240);
            const now = new Date().toISOString();
            const { error: conversationUpdateError } = await db.from("tenant_customer_email_conversations").update({
              last_message_at: now, last_message_preview: preview, updated_at: now, status: "open",
            }).eq("id", conversation.id).eq("tenant_id", conversation.tenant_id);
            if (conversationUpdateError) return Response.json({ error: "Unable to update customer conversation" }, { status: 500 });
            const notificationQueued = await notifyTenantCustomerEmailRecipients(
              conversation.tenant_id, conversation.id, duplicate.id, conversation.customer_name || sender, preview,
            );
            if (!notificationQueued) return Response.json({ error: "Unable to queue customer reply notification" }, { status: 500 });
            return Response.json({ ok: true, duplicate: true, notificationQueued: true });
          }
          const rawText = String(received.text || "");
          const rawHtml = stripQuotedHtml(String(received.html || ""));
          let textBody = stripQuotedReply(rawText || rawHtml.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<\/(p|div|li)\s*>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " "));
          // Tenant customer email messages have the same 18,000-character DB limit as platform messages.
          textBody = textBody.slice(0, 18000);
          let attachments:any[]=[];
          try { attachments=await storeParsedInboundEmailAttachments(received.attachments, emailId,"tenant",conversation.tenant_id,conversation.id); }
          catch(error) { console.error("[sendpository-inbound] tenant attachment processing failed; preserving email body", error); }
          if (!textBody.replace(/[\s\u00a0\u200B-\u200D\uFEFF]/g, "") && !attachments.length) return Response.json({ ok: true, ignored: true, reason: "empty-after-quote-removal" });
          if (!textBody.trim()) textBody="Le client a envoyé "+attachments.length+" pièce(s) jointe(s).";
          const htmlBody = safeEmailHtml(rawHtml, textBody).slice(0, 18000);
          const { data: insertedMessage, error: insertError } = await db.from("tenant_customer_email_messages").insert({
            conversation_id: conversation.id, tenant_id: conversation.tenant_id, sender_id: null,
            sender_type: "customer", sender_name: conversation.customer_name || sender, sender_avatar_url: null,
            body_html: htmlBody, body_text: textBody, attachments, delivery_status: "received", provider_message_id: emailId
          }).select("id").single();
          if (insertError || !insertedMessage) {
            if (insertError?.code === "23505") return Response.json({ ok: true, duplicate: true });
            console.error("[sendpository-inbound] tenant customer reply insert failed", {
              emailId,
              conversationId: conversation.id,
              tenantId: conversation.tenant_id,
              code: insertError?.code || "no-row-returned",
              message: String(insertError?.message || "Database insert returned no row").slice(0, 240),
            });
            return Response.json({ error: "Unable to save customer reply" }, { status: 500 });
          }
          const now = new Date().toISOString();
          const { error: conversationUpdateError } = await db.from("tenant_customer_email_conversations").update({
            last_message_at: now, last_message_preview: textBody.slice(0, 240), updated_at: now, status: "open"
          }).eq("id", conversation.id).eq("tenant_id", conversation.tenant_id);
          if (conversationUpdateError) return Response.json({ error: "Unable to update customer conversation" }, { status: 500 });

          // The message is saved before notifications. On a retry, the duplicate
          // branch above re-queues any notification that was not inserted yet.
          const notificationQueued = await notifyTenantCustomerEmailRecipients(
            conversation.tenant_id, conversation.id, insertedMessage.id,
            conversation.customer_name || sender, textBody,
          );
          if (!notificationQueued) return Response.json({ error: "Unable to queue customer reply notification" }, { status: 500 });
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
          const marker = "<!--sendpository-inbound-id:" + emailId.replace(/[^a-zA-Z0-9_-]/g, "") + "-->";
          const { data: duplicate } = await db.from("eloogo_support_messages").select("id").eq("conversation_id", conversationId).like("body", "%" + marker + "%").limit(1).maybeSingle();
          if (duplicate) return Response.json({ ok: true, duplicate: true });
          const rawText = String(received.text || "");
          const rawHtml = stripQuotedHtml(String(received.html || ""));
          const textBody = stripQuotedReply(rawText || rawHtml.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<\/(p|div|li)\s*>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ")).slice(0, 18000);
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
        if (!contact) return Response.json({ ok: true, ignored: true, reason: "contact-message-not-found" });
        const contactEmail = String(contact.email || "").trim().toLowerCase();
        const ccRecipients = [...(Array.isArray(received.cc) ? received.cc : []), ...(Array.isArray(event.data?.cc) ? event.data.cc : [])].map((value) => String(value).trim().toLowerCase());
        const senderDomain = sender.split("@")[1] || "";
        const contactDomain = contactEmail.split("@")[1] || "";
        const authorizedDelegate = Boolean(contactEmail && ccRecipients.includes(contactEmail) && senderDomain && senderDomain === contactDomain);
        if (contactEmail !== sender && !authorizedDelegate) {
          console.warn("[sendpository-inbound] contact reply sender not authorized", { emailId, contactId, sender, contactEmail, ccRecipients });
          return Response.json({ ok: true, ignored: true, reason: "contact-sender-not-authorized" });
        }

        const rawText = String(received.text || "");
        const rawHtml = stripQuotedHtml(String(received.html || ""));
        const textBody = stripQuotedReply(rawText || rawHtml.replace(/<br\s*\/?\s*>/gi, "\n").replace(/<\/(p|div|li)\s*>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ")).slice(0, 18000);
        const htmlBody = safeEmailHtml(rawHtml, textBody).slice(0, 18000);
        if (!textBody.replace(/[\s\u00a0\u200B-\u200D\uFEFF]/g, "")) return Response.json({ ok: true, ignored: true, reason: "empty-after-quote-removal" });

        const { data: existing, error: existingError } = await db.from("contact_message_replies").select("id").eq("provider_message_id", emailId).maybeSingle();
        if (existingError) {
          console.error("[sendpository-inbound] contact reply duplicate lookup failed", { emailId, code: existingError.code, message: String(existingError.message || "").slice(0, 200) });
          return Response.json({ error: "Unable to verify duplicate contact reply" }, { status: 500 });
        }
        if (existing) return Response.json({ ok: true, duplicate: true });

        const { error: insertError } = await db.from("contact_message_replies").insert({
          contact_message_id: contact.id,
          author_id: null,
          body_html: htmlBody,
          body_text: textBody,
          author_name: contact.name || "Visiteur",
          author_avatar_url: null,
          provider_message_id: emailId,
          delivery_status: "received",
        });
        if (insertError) {
          if (insertError.code === "23505") return Response.json({ ok: true, duplicate: true });
          console.error("[sendpository-inbound] contact reply insert failed", { emailId, contactId, code: insertError.code, message: String(insertError.message || "").slice(0, 240) });
          return Response.json({ error: "Unable to save reply" }, { status: 500 });
        }
        await db.from("contact_messages").update({ handled: false }).eq("id", contact.id);
        return Response.json({ ok: true, notificationQueued: true });
}

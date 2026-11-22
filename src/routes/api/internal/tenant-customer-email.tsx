import { createFileRoute } from "@tanstack/react-router";
import { sendEmail, getTenantSenderAddress } from "@/lib/sendpository-email.server";
import { resolveCustomerDisplayName } from "@/lib/customer-email-identity";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { authorizeTenantPermission } from "@/lib/server/authorization";
import { signInboundEmailAttachments } from "@/lib/server/store-inbound-email-attachments";
import { createCustomerAttachmentLinks } from "@/lib/server/email-attachment-links";
import { formatMessageDateInTimeZone } from "@/lib/message-date";
import { resolveRecipientTimeZone } from "@/lib/server/recipient-timezone";
import { sanitizeCustomerEmailHtml } from "@/lib/server/sanitize-customer-email-html";
import { detectTenantEmailAbuse } from "@/lib/server/tenant-email-abuse";

const outgoingAttachmentTypes=["image/jpeg","image/png","image/webp","application/pdf","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","application/vnd.ms-powerpoint","application/vnd.openxmlformats-officedocument.presentationml.presentation","text/plain","text/csv"] as const;
const outgoingImageSchema=z.object({filename:z.string().trim().min(1).max(180),contentType:z.enum(outgoingAttachmentTypes),content:z.string().min(16).max(7_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/)});
const startSchema = z.object({
  action: z.literal("start"), tenantId: z.string().uuid(),
  customerName: z.string().trim().max(120).optional().default(""),
  customerEmail: z.string().trim().email().max(320),
  subject: z.string().trim().min(1).max(180), bodyHtml: z.string().max(18000).default(""),
  attachments:z.array(outgoingImageSchema).max(3).default([]),
});
const profileSchema = z.object({ action: z.literal("save-profile"), tenantId: z.string().uuid(), displayName: z.string().trim().max(120).default(""), avatarUrl: z.string().url().max(2000).nullable().optional(), signature: z.string().trim().max(300).default(""), signoff: z.string().trim().max(80).default("Cordialement,"), companyLogoUrl: z.string().url().max(2000).nullable().optional() });
const replySchema = z.object({
  action: z.literal("reply"), tenantId: z.string().uuid(),
  conversationId: z.string().uuid(), bodyHtml: z.string().max(18000).default(""),
  attachments:z.array(outgoingImageSchema).max(3).default([]),
});
function esc(v: string) { return v.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;"); }
function plainText(html: string) { return html.replace(/<hr\b[^>]*\/?\s*>/gi,"\n\n").replace(/<br\s*\/?\s*>/gi,"\n").replace(/<\/(p|div|li|blockquote|h[1-6])\s*>/gi,"\n").replace(/<[^>]+>/g," ").replace(/&nbsp;/gi," ").trim().slice(0,18000); }
function base64ByteLength(value:string){const padding=value.endsWith("==")?2:value.endsWith("=")?1:0;return Math.max(0,Math.floor(value.length*3/4)-padding);}
function validEmail(v: string) { return v.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); }
async function authorize(token: string, tenantId: string) {
  const { data: auth, error } = await db.auth.getUser(token);
  if (error || !auth.user) return { user: null, tenant: null };
  const { data: tenant } = await db.from("tenants").select("id,name,slug,email,created_by,sector,settings,status").eq("id",tenantId).maybeSingle();
  if (!tenant || tenant.status !== "active") return { user: null, tenant: null };
  const allowed = await authorizeTenantPermission(db, token, auth.user.id, tenantId, "messages.manage");
  return allowed ? { user: auth.user, tenant } : { user: null, tenant: null };
}
async function isTenantOwner(user: any, tenant: any) {
  if (tenant.created_by === user.id) return true;
  const { data: membership } = await db.from("tenant_members")
    .select("role")
    .eq("tenant_id", tenant.id)
    .eq("user_id", user.id)
    .maybeSingle();
  return membership?.role === "owner";
}
async function identity(user: any, tenantId: string) {
  const { data: profile } = await db.from("profiles").select("*").eq("id",user.id).maybeSingle();
  const meta = { ...(user.app_metadata || {}), ...(user.user_metadata || {}) };
  const profileFields = (profile || {}) as Record<string, unknown>;
  const { data: configured } = await db.from("tenant_customer_email_profiles").select("display_name,avatar_url,signature,signoff").eq("tenant_id",tenantId).eq("user_id",user.id).maybeSingle();
  const name = String(configured?.display_name || meta.display_name || meta.full_name || meta.name || profileFields.full_name || user.email?.split("@")[0] || "Agent").replace(/[<>\r\n"]/g," ").trim().slice(0,120);
  const avatar = [configured?.avatar_url,meta.avatar_url,meta.picture,meta.photo_url,meta.profile_image_url,profileFields.avatar_url,profileFields.photo_url,profileFields.avatar,profileFields.profile_image_url,profileFields.picture].find((v)=>typeof v==="string" && /^https:\/\//i.test(v));
  const signature = String(configured?.signature || "").replace(/[<>\r\n]/g," ").trim().slice(0,300);
  const signoff = String(configured?.signoff ?? "Cordialement,").replace(/[<>\r\n]/g," ").trim().slice(0,80);
  return { name, avatar: typeof avatar === "string" ? avatar.slice(0,2000) : null, signature, signoff, profile };
}
function emailImageUrl(value: string) {
  try {
    const url = new URL(value);
    const marker = "/storage/v1/object/public/eloogo-agent-avatars/";
    if (url.hostname !== "oibvuplacrxpycqcfwmy.supabase.co" || !url.pathname.includes(marker)) return value;
    const storagePath = decodeURIComponent(url.pathname.slice(url.pathname.indexOf(marker) + marker.length));
    if (!/^[0-9a-f-]{36}\/(?:tenant-email\/)?[A-Za-z0-9._-]{1,180}$/i.test(storagePath)) return value;
    return "https://eloogo.app/api/email-image?path=" + encodeURIComponent(storagePath);
  } catch {
    return value;
  }
}
function renderAttachments(value:any) {
 const files=Array.isArray(value)?value.filter((f:any)=>typeof f.filename==="string"):[];
 if(!files.length)return "";
 return '<div style="margin-top:12px;font-family:Verdana,Arial,sans-serif"><div style="font-size:12px;line-height:1.5;color:#202124;margin-bottom:3px">Attachments</div>'+files.map((f:any)=>'<div style="font-size:13px;line-height:1.55;padding:1px 0">'+(typeof f.email_url==="string"?'<a href="'+esc(f.email_url)+'" style="color:#1a73e8;text-decoration:underline">'+esc(String(f.filename).slice(0,180))+'</a>':esc(String(f.filename).slice(0,180)))+'</div>').join("")+'</div>';
}
function emailThread(tenantName: string, logoUrl: string | null, messages: any[], newestFirst = true, recipientTimeZone = "UTC") {
  const rows = (newestFirst ? [...messages].reverse() : messages).map((m) => {
    const isBusiness = m.sender_type === "business";
    const name = String(m.sender_name || (isBusiness ? tenantName : "Client")).slice(0,120);
    const fallback = isBusiness ? "https://eloogo.app/avatars/business.svg" : "https://eloogo.app/avatars/eloogo-support.svg";
    const avatar = typeof m.sender_avatar_url === "string" && /^https:\/\//i.test(m.sender_avatar_url) ? emailImageUrl(m.sender_avatar_url) : fallback;
    const raw = String(m.body_html || "");
    const body = raw.startsWith("[[ELOOGO_HTML_V1]]:") ? sanitizeCustomerEmailHtml(raw.slice("[[ELOOGO_HTML_V1]]:".length)) : esc(m.body_text || "").replace(/\r?\n/g,"<br>");
    const date = formatMessageDateInTimeZone(m.created_at, recipientTimeZone);
    const label = isBusiness ? esc(tenantName) : "CLIENT";
    const signature = String(m.sender_signature || "").trim();
    const signoff = String(m.sender_signoff ?? "Cordialement,").trim();
    const professionalTitle = signature && signature.toLocaleLowerCase() !== name.toLocaleLowerCase() && !signature.toLocaleLowerCase().includes(tenantName.toLocaleLowerCase()) ? signature : "";
    const normalizedBodyText = String(m.body_text || "").replace(/\\s+/g," ").trim().toLocaleLowerCase();
    const normalizedSignoff = signoff.toLocaleLowerCase();
    const normalizedName = name.toLocaleLowerCase();
    const normalizedTenant = tenantName.toLocaleLowerCase();
    const signatureAlreadyInBody = isBusiness && normalizedBodyText.endsWith(normalizedTenant) && normalizedBodyText.includes(normalizedName) && normalizedBodyText.includes(normalizedSignoff);
    const signatureBlock = isBusiness && !signatureAlreadyInBody
      ? '<tr><td colspan="2" style="padding:0;border:0;word-break:normal!important;word-wrap:normal!important;overflow-wrap:normal!important;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;table-layout:auto;margin:0;word-break:normal!important;word-wrap:normal!important;overflow-wrap:normal!important;"><tr><td width="68" style="width:68px;padding:0;font-size:1px;line-height:1px;">&nbsp;</td><td style="padding:0;word-break:normal!important;word-wrap:normal!important;overflow-wrap:normal!important;white-space:normal!important;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;table-layout:auto;margin:0;font-family:Georgia,Times New Roman,serif;color:#2b2e2f;word-break:normal!important;word-wrap:normal!important;overflow-wrap:normal!important;"><tr><td height="35" style="height:35px;padding:0;font-size:1px;line-height:35px;">&nbsp;</td></tr><tr><td style="padding:0 0 8px;font-size:14px;line-height:22px;vertical-align:top;white-space:normal!important;word-break:normal!important;word-wrap:normal!important;overflow-wrap:normal!important;hyphens:none!important;">'+esc(signoff)+'</td></tr><tr><td style="padding:0 0 8px;font-size:14px;line-height:22px;vertical-align:top;white-space:normal!important;word-break:normal!important;word-wrap:normal!important;overflow-wrap:normal!important;hyphens:none!important;">'+esc(name)+(professionalTitle?' | '+esc(professionalTitle):'')+'</td></tr><tr><td style="padding:0;font-size:14px;line-height:22px;font-weight:400;vertical-align:top;white-space:normal!important;word-break:normal!important;word-wrap:normal!important;overflow-wrap:normal!important;hyphens:none!important;">'+esc(tenantName)+'</td></tr></table></td></tr></table></td></tr>'
      : "";
    return '<tr><td colspan="2" style="padding:18px 0 14px;border-top:1px solid #e4e7ec;font-size:1px;line-height:1px;">&nbsp;</td></tr><tr><td width="54" valign="top" style="width:54px;padding:0 14px 0 0;"><img src="'+esc(avatar)+'" width="40" height="40" alt="" style="display:block;width:40px;height:40px;border-radius:5px;object-fit:cover;border:1px solid #e4e7ec;background:#f8fafc;"></td><td valign="top" style="font-family:Georgia,Times New Roman,serif;min-width:0;overflow-wrap:break-word;word-break:normal;"><div style="font-family:Verdana,Arial,sans-serif;font-size:15px;line-height:22px;color:#202124;"><strong>'+esc(name)+'</strong> <span style="font-size:11px;line-height:16px;color:#667085;text-transform:uppercase;">('+label+')</span></div><div style="font-family:Verdana,Arial,sans-serif;font-size:13px;line-height:20px;color:#667085;padding:3px 0 10px;">'+esc(date)+'</div><div class="eloogo-message-body" style="display:block!important;position:static!important;height:auto!important;max-height:none!important;overflow:visible!important;clear:both;margin:0;padding:0;font-size:14px;line-height:24px;color:#2b2e2f;overflow-wrap:anywhere;word-break:break-word;">'+body+'</div>'+renderAttachments(m.attachments)+'</td></tr>'+signatureBlock;
  }).join("");
  return '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>'+esc(tenantName)+'</title><style type="text/css">.eloogo-message-body hr{display:block!important;border:0!important;border-top:1px solid #d1d5db!important;height:1px!important;margin:20px 0!important;padding:0!important}.eloogo-message-body hr{display:block!important;border:0!important;border-top:1px solid #d1d5db!important;height:1px!important;margin:20px 0!important;padding:0!important}.eloogo-message-body p{display:block!important;position:static!important;height:auto!important;max-height:none!important;overflow:visible!important;margin:0 0 14px!important;padding:0!important;line-height:24px!important}.eloogo-message-body div{position:static!important;max-height:none!important;overflow:visible!important}.eloogo-message-body img{max-width:100%!important;height:auto!important}</style></head><body style="margin:0;padding:0;background:#fff;color:#2b2e2f;font-family:Verdana,Arial,sans-serif;font-size:14px;line-height:1.65;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;background:#fff;"><tr><td align="center" style="padding:20px 12px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:640px;border-collapse:collapse;"><tr><td align="center" style="padding:0 0 22px;text-align:center;vertical-align:middle;"><table role="presentation" align="center" width="48" cellpadding="0" cellspacing="0" border="0" style="width:48px;margin:0 auto;border-collapse:collapse;"><tr><td align="center" width="48" height="48" style="width:48px;height:48px;padding:0;text-align:center;vertical-align:middle;">'+(logoUrl?'<img src="'+esc(emailImageUrl(logoUrl))+'" width="48" height="48" alt="'+esc(tenantName)+'" style="display:block;width:48px!important;height:48px!important;max-width:48px;max-height:48px;object-fit:contain;border:0;margin:0;padding:0;">':'<div style="width:48px;height:48px;font-family:Arial,sans-serif;font-size:9px;font-weight:700;line-height:48px;color:#202124;text-align:center;">'+esc(tenantName)+'</div>')+'</td></tr></table></td></tr>'+rows+'</table></td></tr></table></body></html>';
}
export const Route = createFileRoute("/api/internal/tenant-customer-email")({
  server: { handlers: {
    GET: async ({ request }) => {
      const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
      if(!token||token.length>4096) return Response.json({error:"Authentification requise."},{status:401});
      const url=new URL(request.url); const tenantId=url.searchParams.get("tenantId")||""; const conversationId=url.searchParams.get("conversationId");
      if(!z.string().uuid().safeParse(tenantId).success) return Response.json({error:"Espace invalide."},{status:400});
      const {user,tenant}=await authorize(token,tenantId); if(!user||!tenant) return Response.json({error:"Accès refusé."},{status:403});
      const {data:emailProfile}=await db.from("tenant_customer_email_profiles").select("display_name,avatar_url,signature,signoff").eq("tenant_id",tenant.id).eq("user_id",user.id).maybeSingle();
      const settings=(tenant.settings&&typeof tenant.settings==="object")?tenant.settings as Record<string,unknown>:{};
      const logoUrl=[settings.email_logo_url,settings.logo_url,settings.logoUrl,settings.brand_logo_url,settings.branding&&typeof settings.branding==="object"?(settings.branding as Record<string,unknown>).logo_url:null].find((v)=>typeof v==="string"&&/^https:\/\//i.test(v)) as string|null|undefined;
      if(conversationId){
        const {data:conversation,error}=await db.from("tenant_customer_email_conversations").select("*").eq("tenant_id",tenantId).eq("id",conversationId).maybeSingle();
        if(error||!conversation) return Response.json({error:"Conversation introuvable."},{status:404});
        const {data:messages,error:messagesError}=await db.from("tenant_customer_email_messages").select("*").eq("tenant_id",tenantId).eq("conversation_id",conversationId).order("created_at",{ascending:true}).limit(200);
        if(messagesError) return Response.json({error:"Impossible de charger les messages."},{status:500});
        const enriched=await Promise.all((messages||[]).map(async (message:any)=>({...message,attachments:await signInboundEmailAttachments(message.attachments)})));
        return Response.json({conversation,messages:enriched,emailHtml:emailThread(tenant.name,logoUrl||null,await createCustomerAttachmentLinks(messages||[],"tenant"),false),emailProfile,companyLogoUrl:logoUrl||null});
      }
      const {data,error}=await db.from("tenant_customer_email_conversations").select("id,tenant_id,customer_name,customer_email,subject,status,last_message_at,last_message_preview,created_at").eq("tenant_id",tenantId).order("last_message_at",{ascending:false}).limit(300);
      if(error) return Response.json({error:"Impossible de charger les conversations."},{status:500});
      return Response.json({conversations:data||[],emailProfile,companyLogoUrl:logoUrl||null});
    },
    POST: async ({ request }) => {
      const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
      if(!token||token.length>4096) return Response.json({error:"Authentification requise."},{status:401});
      const raw=await request.json().catch(()=>null);
      const parsedProfile=profileSchema.safeParse(raw);
      if(parsedProfile.success){
        const {user,tenant}=await authorize(token,parsedProfile.data.tenantId); if(!user||!tenant) return Response.json({error:"Accès refusé à cet espace."},{status:403});
        const p=parsedProfile.data;
        const owner = await isTenantOwner(user, tenant);
        const {error}=await db.from("tenant_customer_email_profiles").upsert({tenant_id:tenant.id,user_id:user.id,display_name:p.displayName.trim().slice(0,120),avatar_url:p.avatarUrl||null,signature:p.signature.trim().slice(0,300),signoff:p.signoff.trim().slice(0,80),updated_at:new Date().toISOString()},{onConflict:"tenant_id,user_id"});
        if(error) return Response.json({error:"Impossible d’enregistrer le profil e-mail."},{status:500});
        // The company-wide email logo belongs exclusively to the workspace owner.
        // Team members can only save their own sender identity and sign-off.
        if(owner) {
          const settings={...((tenant.settings&&typeof tenant.settings==="object")?tenant.settings:{})} as Record<string,unknown>;
          if(p.companyLogoUrl) settings.email_logo_url=p.companyLogoUrl; else delete settings.email_logo_url;
          const {error:logoError}=await db.from("tenants").update({settings}).eq("id",tenant.id);
          if(logoError) return Response.json({error:"Profil enregistré, mais le logo de l’entreprise n’a pas pu être enregistré."},{status:500});
        }
        return Response.json({ok:true});
      }
      const parsedStart=startSchema.safeParse(raw); const parsedReply=replySchema.safeParse(raw);
      const input=parsedStart.success?parsedStart.data:parsedReply.success?parsedReply.data:null;
      if(!input) return Response.json({error:"Vérifiez les informations du message."},{status:400});
      const {user,tenant}=await authorize(token,input.tenantId); if(!user||!tenant) return Response.json({error:"Accès refusé à cet espace."},{status:403});
      const agent=await identity(user,tenant.id);
      const {data:emailControl,error:controlError}=await db.from("tenant_email_security_controls").select("status,reason").eq("tenant_id",tenant.id).maybeSingle();
      if(controlError) return Response.json({error:"Le contrôle de sécurité des e-mails est temporairement indisponible."},{status:503});
      if(emailControl && emailControl.status!=="active") return Response.json({error:"Les envois d’e-mails de cet espace sont temporairement suspendus pendant un examen de sécurité. Consultez les notifications de votre espace ou contactez ElooGo."},{status:423});
      const imageFiles=input.attachments||[];
      let totalImageBytes=0;
      for(const file of imageFiles){const size=base64ByteLength(file.content);totalImageBytes+=size;if(size<1||size>5*1024*1024||totalImageBytes>8*1024*1024)return Response.json({error:"Chaque pièce jointe doit peser 5 Mo maximum et le total 8 Mo."},{status:400});}
      const html=sanitizeCustomerEmailHtml(input.bodyHtml||"<p>Image jointe</p>"); const textBody=plainText(html);
      if(!textBody.replace(/[\s\u00a0\u200B-\u200D\uFEFF]/g,"")&&!imageFiles.length) return Response.json({error:"Le message est vide."},{status:400});
      const from=getTenantSenderAddress(tenant.slug);
      if(!process.env.SENDPOSITORY_API_KEY||!validEmail(from)) return Response.json({error:"L’envoi d’e-mails n’est pas configuré."},{status:503});
      let conversation:any; let recipient:string; let safeSubject:string;
      if(parsedStart.success){
        recipient=parsedStart.data.customerEmail.trim().toLowerCase(); if(!validEmail(recipient)) return Response.json({error:"Adresse e-mail invalide."},{status:422});
        safeSubject=parsedStart.data.subject.replace(/[\r\n]/g," ").trim().slice(0,180);
        const {data,error}=await db.from("tenant_customer_email_conversations").insert({tenant_id:tenant.id,customer_name:resolveCustomerDisplayName(parsedStart.data.customerName, recipient),customer_email:recipient,subject:safeSubject,created_by:user.id}).select("*").single();
        if(error||!data) return Response.json({error:"Impossible de créer la conversation."},{status:500}); conversation=data;
      } else {
        const {data,error}=await db.from("tenant_customer_email_conversations").select("*").eq("tenant_id",tenant.id).eq("id",parsedReply.data.conversationId).maybeSingle();
        if(error||!data) return Response.json({error:"Conversation introuvable."},{status:404});
        if(data.status!=="open") return Response.json({error:"Cette conversation est clôturée."},{status:409});
        conversation=data; recipient=data.customer_email; safeSubject=data.subject;
      }
      const {data:approvedBrandRows,error:brandAuthorizationError}=await db.from("platform_brand_authorization_requests").select("brand_name").eq("tenant_id",tenant.id).eq("status","approved");
      if(brandAuthorizationError) return Response.json({error:"La vérification des autorisations de marque est temporairement indisponible. Aucun e-mail n’a été envoyé."},{status:503});
      const abuse=detectTenantEmailAbuse({tenantName:tenant.name,subject:safeSubject,bodyText:textBody,bodyHtml:html,attachmentNames:imageFiles.map((file:any)=>file.filename),authorizedBrands:(approvedBrandRows||[]).map((row:any)=>row.brand_name)});
      if(abuse){
        const {data:securityCase,error:caseError}=await db.from("tenant_email_security_cases").insert({
          tenant_id:tenant.id,created_by:user.id,owner_email:tenant.email||null,severity:abuse.severity,status:"open",
          detection_rule:abuse.rule,reasons:abuse.reasons,sender_identity:tenant.name+" <"+from+">",
          recipient,subject:safeSubject,body_excerpt:textBody.slice(0,4000),
          evidence:{brand:abuse.brand,actor_user_id:user.id,endpoint:"tenant-customer-email",detected_at:new Date().toISOString()}
        }).select("id").single();
        if(caseError) return Response.json({error:"L’envoi a été bloqué par le contrôle anti-usurpation, mais le dossier de sécurité n’a pas pu être enregistré. Aucun e-mail n’a été envoyé."},{status:503});
        if(securityCase?.id){
          await db.from("notifications").insert({
            tenant_id:tenant.id,user_id:tenant.created_by||user.id,recipient_email:tenant.email||null,recipient_name:tenant.name,
            event_key:"tenant_email_security_review",title:"Envois e-mail temporairement suspendus",
            body:"Un message a été bloqué par les contrôles anti-usurpation. Un dossier de sécurité est ouvert. Vous pouvez fournir des explications à l’équipe ElooGo depuis votre espace.",
            action_url:"/app/dashboard",entity_type:"tenant_email_security_case",entity_id:securityCase.id
          });
          const [{data:admins},{data:staff}]=await Promise.all([
            db.from("user_roles").select("user_id").eq("role","admin"),
            db.from("platform_staff").select("user_id,department,departments,permissions").eq("active",true)
          ]);
          const securityRecipients=new Set<string>((admins||[]).map((row:any)=>row.user_id).filter(Boolean));
          for(const row of staff||[])if(row.department==="support"||row.department==="product"||(row.departments||[]).includes("support")||(row.departments||[]).includes("product")||(row.permissions||[]).includes("support.manage"))if(row.user_id)securityRecipients.add(row.user_id);
          if(securityRecipients.size) await db.from("platform_notifications").insert([...securityRecipients].map(user_id=>({
            user_id,event_key:"tenant_email_security_case_opened",
            title:"Nouveau dossier de sécurité e-mail",
            body:"Un message a été bloqué pour suspicion de phishing. Examiner le dossier dans le centre de sécurité ElooGo.",
            action_url:"/support"
          })));
        }
        return Response.json({error:"E-mail bloqué pour vérification : le message présente plusieurs signaux d’usurpation. Le dossier est transmis à ElooGo ; les autres messages légitimes de l’espace ne sont pas automatiquement suspendus."},{status:403,headers:{"X-ElooGo-Security-Case":"created"}});
      }
      const {data:message,error:insertError}=await db.from("tenant_customer_email_messages").insert({
        conversation_id:conversation.id,tenant_id:tenant.id,sender_id:user.id,sender_type:"business",sender_name:agent.name,sender_avatar_url:agent.avatar,sender_signature:agent.signature,sender_signoff:agent.signoff,
        body_html:"[[ELOOGO_HTML_V1]]:"+html,body_text:textBody||"Pièce jointe envoyée",attachments:imageFiles.map((file:any)=>({id:crypto.randomUUID(),filename:file.filename,content_type:file.contentType,size:base64ByteLength(file.content),is_image:file.contentType.startsWith("image/"),sent_as_email:true,signed_url:null})),delivery_status:"pending"
      }).select("*").single();
      if(insertError||!message) return Response.json({error:"Impossible d’enregistrer le message."},{status:500});
      const {data:history}=await db.from("tenant_customer_email_messages").select("*").eq("tenant_id",tenant.id).eq("conversation_id",conversation.id).order("created_at",{ascending:true}).limit(200);
      const emailHistory=await createCustomerAttachmentLinks(history||[message],"tenant");
      const recipientTimeZone = await resolveRecipientTimeZone(null, recipient, tenant.id);
      const tenantSettings = (tenant.settings && typeof tenant.settings === "object" ? tenant.settings : {}) as Record<string, any>;
      const emailLogo = [tenantSettings.email_logo_url,tenantSettings.logo_url,tenantSettings.logoUrl,tenantSettings.brand_logo_url,tenantSettings.branding?.logo_url].find((v:any)=>typeof v==="string"&&/^https:\/\//i.test(v)) as string|undefined;
      const result=await sendEmail({
        to:recipient,
        sender:{name:tenant.name,email:from},
        subject:safeSubject,
        htmlContent:emailThread(tenant.name,emailLogo||null,emailHistory,true,recipientTimeZone),
        textContent:(history||[message]).map((m:any)=>m.sender_name+"\n"+m.body_text).join("\n\n------------------------------\n\n"),
        replyTo:{email:"customer+"+conversation.id+"@eloogo.app"},
        attachment:imageFiles.map((file:any)=>({name:file.filename,content:file.content})),
        headers:{"X-ElooGo-Tenant-ID":tenant.id,"X-ElooGo-Conversation-ID":conversation.id},
        idempotencyKey:"eloogo-tenant-email-"+message.id,
      });
      if(!result.ok){
        const deliveryDiagnostic=(result.status?"HTTP "+result.status+": ":"")+String(result.error||"Échec Sendpository");
        await db.from("tenant_customer_email_messages").update({delivery_status:"failed",delivery_error:deliveryDiagnostic.slice(0,500)}).eq("id",message.id);
        return Response.json({error:"Le message est enregistré, mais l’envoi de l’e-mail a échoué."},{status:502});
      }
      await db.from("tenant_customer_email_messages").update({delivery_status:"sent",provider_message_id:result.id||null}).eq("id",message.id);
      const preview=textBody.replace(/\s+/g," ").slice(0,240);
      await db.from("tenant_customer_email_conversations").update({last_message_at:new Date().toISOString(),last_message_preview:preview,updated_at:new Date().toISOString()}).eq("id",conversation.id).eq("tenant_id",tenant.id);
      return Response.json({ok:true,conversationId:conversation.id,emailId:result.id||null});
    }
  }}
});

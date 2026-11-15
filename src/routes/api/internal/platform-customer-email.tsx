import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { authorizePlatformSupport } from "@/lib/server/authorization";
import { signInboundEmailAttachments } from "@/lib/server/store-inbound-email-attachments";
import { createCustomerAttachmentLinks } from "@/lib/server/email-attachment-links";
import { formatMessageDateInTimeZone } from "@/lib/message-date";
import { resolveRecipientTimeZone } from "@/lib/server/recipient-timezone";
import { getPlatformEmailMailbox } from "@/lib/platform-email-mailboxes";

const outgoingImageSchema=z.object({filename:z.string().trim().min(1).max(180),contentType:z.enum(["image/jpeg","image/png","image/webp"]),content:z.string().min(16).max(7_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/)});
const startSchema=z.object({action:z.literal("start"),conversationType:z.enum(["external","mailbox"]).default("external"),customerName:z.string().trim().max(120).default(""),customerEmail:z.string().trim().email().max(320),subject:z.string().trim().min(1).max(180),mailboxAddress:z.enum(["support@eloogo.app","security@eloogo.app","contact@eloogo.app","billing@eloogo.app","partnerships@eloogo.app","sales@eloogo.app","privacy@eloogo.app","abuse@eloogo.app","info@eloogo.app"]).default("support@eloogo.app"),bodyHtml:z.string().max(17980).default(""),attachments:z.array(outgoingImageSchema).max(3).default([])});
const replySchema=z.object({action:z.literal("reply"),conversationId:z.string().uuid(),bodyHtml:z.string().max(18000).default(""),attachments:z.array(outgoingImageSchema).max(3).default([])});
const statusSchema=z.object({action:z.literal("status"),conversationId:z.string().uuid(),status:z.enum(["open","closed"])});
function esc(v:string){return v.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");}
function sanitize(input:string){return input.replace(/<(script|style|iframe|object|embed|form|svg|math)[^>]*>[\s\S]*?<\/\1\s*>/gi,"").replace(/<!--([\s\S]*?)-->/g,"").replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi,"").replace(/\s+(href|src)\s*=\s*(['"])\s*javascript:[\s\S]*?\2/gi,"").replace(/<(?!\/?(?:p|br|strong|b|em|i|u|ul|ol|li|blockquote|h[1-6]|a|img|span|div)\b)[^>]*>/gi,"").slice(0,18000);}
function plain(html:string){return html.replace(/<br\s*\/?\s*>/gi,"\n").replace(/<\/(p|div|li|blockquote|h[1-6])\s*>/gi,"\n").replace(/<[^>]+>/g," ").replace(/&nbsp;/gi," ").trim().slice(0,18000);}
async function authorize(request:Request){
 const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
 if(!token||token.length>4096)return null;
 const {data,error}=await db.auth.getUser(token);const user=data.user;if(error||!user)return null;
 const [{data:roles},{data:staff}]=await Promise.all([
  db.from("user_roles").select("role").eq("user_id",user.id),
  db.from("platform_staff").select("department,departments,permissions").eq("user_id",user.id).eq("active",true).maybeSingle()
 ]);
 const admin=(roles||[]).some((row:any)=>row.role==="admin");
 const support=await authorizePlatformSupport(db,user.id,token);
 if(!admin&&!support)return null;
 return {...user,_emailAccess:{admin,support,security:admin}};
}
function canAccessDepartment(user:any,department:string){
 const access=user?._emailAccess;
 return department==="security" ? Boolean(access?.security) : Boolean(access?.admin||access?.support);
}
function base64ByteLength(value:string){const padding=value.endsWith("==")?2:value.endsWith("=")?1:0;return Math.max(0,Math.floor(value.length*3/4)-padding);}
async function platformEmailLogo(){const {data}=await db.from("platform_settings").select("email_brand_logo_url").eq("id",1).maybeSingle();return typeof data?.email_brand_logo_url==="string"&&/^https:\/\//i.test(data.email_brand_logo_url)?data.email_brand_logo_url:"https://eloogo.app/icon-512.png";}
async function agentIdentity(user:any){
 const [{data:profile},{data:staff},{data:settings}]=await Promise.all([
  db.from("profiles").select("full_name,avatar_url").eq("id",user.id).maybeSingle(),
  db.from("platform_staff").select("display_name,email_title,email_signoff").eq("user_id",user.id).eq("active",true).maybeSingle(),
  db.from("platform_settings").select("email_brand_logo_url,email_default_signoff,email_default_title").eq("id",1).maybeSingle()
 ]);
 const meta={...(user.app_metadata||{}),...(user.user_metadata||{})};
 const clean=(v:any,max:number)=>String(v||"").replace(/[<>\r\n]/g," ").trim().slice(0,max);
 const avatar=[meta.avatar_url,meta.picture,profile?.avatar_url].find((v:any)=>typeof v==="string"&&/^https:\/\//i.test(v))||null;
 const logo=typeof settings?.email_brand_logo_url==="string"&&/^https:\/\//i.test(settings.email_brand_logo_url)?settings.email_brand_logo_url:"https://eloogo.app/icon-512.png";
 return {name:clean(meta.display_name||meta.full_name||meta.name||staff?.display_name||profile?.full_name||user.email?.split("@")[0]||"Équipe ElooGo",120),avatar,title:clean(meta.professional_title||staff?.email_title||settings?.email_default_title||"Équipe ElooGo",160),signoff:clean(meta.email_signoff||staff?.email_signoff||settings?.email_default_signoff||"Cordialement,",160),logo};
}
function renderAttachments(value:any) {
 const files=Array.isArray(value)?value.filter((f:any)=>typeof f.filename==="string"):[];
 if(!files.length)return "";
 return '<div style="margin-top:12px;font-family:Verdana,Arial,sans-serif"><div style="font-size:12px;line-height:1.5;color:#202124;margin-bottom:3px">Attachments</div>'+files.map((f:any)=>'<div style="font-size:13px;line-height:1.55;padding:1px 0">'+(typeof f.email_url==="string"?'<a href="'+esc(f.email_url)+'" style="color:#1a73e8;text-decoration:underline">'+esc(String(f.filename).slice(0,180))+'</a>':esc(String(f.filename).slice(0,180)))+'</div>').join("")+'</div>';
}
function renderThread(messages:any[], newestFirst=true, brandLogo="https://eloogo.app/icon-512.png", recipientTimeZone="UTC"){
 return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style type="text/css">.eloogo-message-body p{display:block!important;position:static!important;height:auto!important;max-height:none!important;overflow:visible!important;margin:0 0 14px!important;padding:0!important;line-height:24px!important}.eloogo-message-body div{position:static!important;max-height:none!important;overflow:visible!important}.eloogo-message-body img{max-width:100%!important;height:auto!important}</style></head><body style="margin:0;padding:20px 12px;background:#fff;font-family:Verdana,Arial,sans-serif;color:#202124"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:640px;margin:auto;border-collapse:collapse"><tr><td align="center" style="padding:0 0 22px"><img src="'+esc(brandLogo)+'" width="48" height="48" alt="ElooGo" style="display:block;width:48px;height:48px;object-fit:contain;border:0"></td></tr>'+(newestFirst?[...messages].reverse():messages).map(m=>{
  const fromTeam=m.sender_type==="eloogo";const name=esc(String(m.sender_name||"ElooGo").slice(0,120));const avatar=typeof m.sender_avatar_url==="string"&&/^https:\/\//i.test(m.sender_avatar_url)?m.sender_avatar_url:(fromTeam?"https://eloogo.app/avatars/eloogo-support.svg":"https://eloogo.app/avatars/business.svg");
  const raw=String(m.body_html||"");const body=raw.startsWith("[[ELOOGO_HTML_V1]]:")?raw.slice("[[ELOOGO_HTML_V1]]:".length):esc(m.body_text||"").replace(/\r?\n/g,"<br>"); const label=fromTeam?"ELOOGO":"CLIENT";
  const date=formatMessageDateInTimeZone(m.created_at, recipientTimeZone);
  const signature=String(m.sender_signature||"").trim();
  const title=String(m.sender_title||"").trim();
  const signoff=String(m.sender_signoff||"Cordialement,").trim();
  const professionalTitle=title || signature;
  const signatureBlock=fromTeam?'<div style="display:block;width:100%;padding-top:35px;font:14px/22px Georgia,Times New Roman,serif;color:#2b2e2f;white-space:normal!important;word-break:normal!important;overflow-wrap:break-word!important;hyphens:none!important"><p style="display:block;margin:0 0 8px;padding:0;white-space:normal!important;word-break:normal!important;overflow-wrap:break-word!important;hyphens:none!important">'+esc(signoff)+'</p><p style="display:block;margin:0 0 8px;padding:0;white-space:normal!important;word-break:normal!important;overflow-wrap:break-word!important;hyphens:none!important">'+esc(String(m.sender_name||"ElooGo"))+' | '+esc(professionalTitle)+'</p><p style="display:block;margin:0;padding:0;font-weight:400;white-space:normal!important;word-break:normal!important;overflow-wrap:break-word!important;hyphens:none!important">ELOOGO</p></div>':"";
  return '<tr><td colspan="2" style="padding:18px 0 14px;border-top:1px solid #e4e7ec;font-size:1px;line-height:1px"></td></tr><tr><td width="54" valign="top" style="width:54px;padding:0 14px 0 0"><img src="'+esc(avatar)+'" width="40" height="40" alt="" style="display:block;width:40px;height:40px;border-radius:5px;object-fit:cover;border:1px solid #e4e7ec;background:#f8fafc"></td><td valign="top" style="word-break:normal!important;overflow-wrap:break-word!important"><div style="font:600 15px/22px Verdana,Arial,sans-serif;color:#202124"><strong>'+name+'</strong> <span style="font:11px Verdana,Arial,sans-serif;color:#667085;text-transform:uppercase">('+label+')</span></div><div style="font:13px/20px Verdana,Arial,sans-serif;color:#667085;padding:3px 0 10px">'+esc(date)+'</div><div class="eloogo-message-body" style="display:block!important;position:static!important;height:auto!important;max-height:none!important;overflow:visible!important;clear:both;margin:0;padding:0;font:14px/24px Georgia,Times New Roman,serif;color:#2b2e2f;overflow-wrap:anywhere;word-break:break-word">'+body+'</div>'+renderAttachments(m.attachments)+signatureBlock+'</td></tr>';
 }).join("")+'</table></body></html>';
}
export const Route=createFileRoute("/api/internal/platform-customer-email")({server:{handlers:{
 GET:async({request})=>{
  const user=await authorize(request);if(!user)return Response.json({error:"Accès réservé à l’équipe ElooGo."},{status:403});
  const id=new URL(request.url).searchParams.get("conversationId");
  if(id){const {data:conversation,error}=await db.from("platform_customer_email_conversations").select("*").eq("id",id).maybeSingle();if(error||!conversation||!canAccessDepartment(user,conversation.department||"support"))return Response.json({error:"Conversation introuvable."},{status:404});const {data:messages,error:me}=await db.from("platform_customer_email_messages").select("*").eq("conversation_id",id).order("created_at",{ascending:true}).limit(200);if(me)return Response.json({error:"Impossible de charger les messages."},{status:500});const enriched=await Promise.all((messages||[]).map(async (message:any)=>({...message,attachments:await signInboundEmailAttachments(message.attachments)})));
  return Response.json({conversation,messages:enriched,emailHtml:renderThread(await createCustomerAttachmentLinks(messages||[],"platform"),false,await platformEmailLogo())});}
  const view=new URL(request.url).searchParams.get("view")==="mailboxes"?"mailbox":"external";
  let listQuery=db.from("platform_customer_email_conversations").select("id,customer_name,customer_email,subject,status,last_message_at,last_message_preview,created_at,mailbox_address,department,conversation_type").eq("conversation_type",view).order("last_message_at",{ascending:false}).limit(500);
  if(!user._emailAccess.admin&&!user._emailAccess.support&&user._emailAccess.security)listQuery=listQuery.eq("department","security");
  else if(!user._emailAccess.admin&&!user._emailAccess.security)listQuery=listQuery.neq("department","security");
  const {data,error}=await listQuery;
  if(error)return Response.json({error:"Impossible de charger la boîte e-mail."},{status:500});return Response.json({conversations:data||[]});
 },
 POST:async({request})=>{
  const user=await authorize(request);if(!user)return Response.json({error:"Accès réservé à l’équipe ElooGo."},{status:403});
  const payload=await request.json().catch(()=>null);
  const statusUpdate=statusSchema.safeParse(payload);
  if(statusUpdate.success){
   const {data:conversation,error:lookupError}=await db.from("platform_customer_email_conversations").select("id,department,status").eq("id",statusUpdate.data.conversationId).maybeSingle();
   if(lookupError||!conversation)return Response.json({error:"Conversation introuvable."},{status:404});
   if(!canAccessDepartment(user,conversation.department||"support"))return Response.json({error:"Accès réservé à cette boîte."},{status:403});
   const {data:updated,error}=await db.from("platform_customer_email_conversations").update({status:statusUpdate.data.status,updated_at:new Date().toISOString()}).eq("id",conversation.id).select("id,status").maybeSingle();
   if(error)return Response.json({error:"Impossible de modifier le statut de la conversation."},{status:500});
   if(!updated)return Response.json({error:"La conversation n’a pas été modifiée. Actualisez la boîte puis réessayez."},{status:409});
   await db.from("platform_audit_logs").insert({actor_id:user.id,action:statusUpdate.data.status==="closed"?"platform.email_conversation_closed":"platform.email_conversation_reopened",details:{conversation_id:conversation.id}});
   return Response.json({ok:true,status:updated.status});
  }
  const start=startSchema.safeParse(payload);
  const reply=replySchema.safeParse(payload);
  if(!start.success&&!reply.success)return Response.json({error:"Données du message invalides. Vérifiez le destinataire, l’objet et le contenu."},{status:400});
  const input=start.success?start.data:reply.data;
  const identity=await agentIdentity(user);
  const imageFiles=input.attachments||[];
  let totalImageBytes=0;
  for(const file of imageFiles){
   const size=base64ByteLength(file.content);
   totalImageBytes+=size;
   if(size<1||size>5*1024*1024||totalImageBytes>8*1024*1024)return Response.json({error:"Les images doivent peser 5 Mo maximum chacune et 8 Mo au total."},{status:400});
  }
  const html=sanitize(input.bodyHtml||"<p>Image jointe</p>").slice(0,17980);
  const text=plain(html);
  if(!text&&!imageFiles.length)return Response.json({error:"Le message est vide."},{status:400});
  const key=process.env.RESEND_API_KEY,from=(process.env.EMAIL_FROM||"support@eloogo.app").trim();
  if(!key||!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(from))return Response.json({error:"Le service e-mail ElooGo n’est pas configuré."},{status:503});
  let conversation:any,recipient:string,subject:string;
  if(start.success){
   recipient=start.data.customerEmail.trim().toLowerCase();subject=start.data.subject.replace(/[\r\n]/g," ").slice(0,180);
   const mailbox=getPlatformEmailMailbox(start.data.mailboxAddress);
   if(!canAccessDepartment(user,mailbox.department))return Response.json({error:"Vous n’avez pas accès à cette boîte de réception."},{status:403});
   const {data,error}=await db.from("platform_customer_email_conversations").insert({customer_name:start.data.customerName,customer_email:recipient,subject,created_by:user.id,mailbox_address:mailbox.address,department:mailbox.department,conversation_type:start.data.conversationType}).select("*").single();
   if(error||!data)return Response.json({error:"Impossible de créer la conversation."},{status:500});
   conversation=data;
  }else{
   const {data,error}=await db.from("platform_customer_email_conversations").select("*").eq("id",reply.data.conversationId).maybeSingle();
   if(error||!data)return Response.json({error:"Conversation introuvable."},{status:404});
   if(!canAccessDepartment(user,data.department||"support"))return Response.json({error:"Accès réservé à cette boîte."},{status:403});
   conversation=data;recipient=data.customer_email;subject=data.subject;
  }
  const {data:message,error:insertError}=await db.from("platform_customer_email_messages").insert({conversation_id:conversation.id,sender_id:user.id,sender_type:"eloogo",sender_name:identity.name,sender_avatar_url:identity.avatar,sender_signature:identity.title,sender_title:identity.title,sender_signoff:identity.signoff,body_html:"[[ELOOGO_HTML_V1]]:"+html,body_text:text||"Image jointe",attachments:imageFiles.map((file:any)=>({id:crypto.randomUUID(),filename:file.filename,content_type:file.contentType,size:base64ByteLength(file.content),is_image:true,sent_as_email:true,signed_url:null})),delivery_status:"pending"}).select("*").single();
  if(insertError||!message)return Response.json({error:"Impossible d’enregistrer le message."},{status:500});
  const {data:history}=await db.from("platform_customer_email_messages").select("*").eq("conversation_id",conversation.id).order("created_at",{ascending:true}).limit(200);
  const thread=history||[message];
  const recipientTimeZone = await resolveRecipientTimeZone(null, recipient);
  const emailThread=await createCustomerAttachmentLinks(thread,"platform");
  const mailbox=getPlatformEmailMailbox(conversation.mailbox_address||from);
  const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"eloogo-platform-email-"+message.id},body:JSON.stringify({from:"ElooGo "+mailbox.label+" <"+mailbox.address+">",to:[recipient],reply_to:"platform+"+conversation.id+"@eloogo.app",subject,html:renderThread(emailThread,true,identity.logo,recipientTimeZone),text:thread.map((m:any)=>m.sender_name+"\n"+m.body_text).join("\n\n------------------------------\n\n"),attachments:imageFiles.map((file:any)=>({filename:file.filename,content:file.content,content_type:file.contentType})),headers:{"X-ElooGo-Platform-Conversation-ID":conversation.id}}),signal:AbortSignal.timeout(15000)});
  const result=await response.json().catch(()=>({})) as any;
  if(!response.ok){await db.from("platform_customer_email_messages").update({delivery_status:"failed",delivery_error:String(result.message||"Échec Resend").slice(0,500)}).eq("id",message.id);return Response.json({error:"Message enregistré, mais l’envoi de l’e-mail a échoué : "+String(result.message||"erreur du fournisseur").slice(0,240)},{status:502});}
  await db.from("platform_customer_email_messages").update({delivery_status:"sent",resend_email_id:result.id||null}).eq("id",message.id);
  await db.from("platform_customer_email_conversations").update({last_message_at:new Date().toISOString(),last_message_preview:text.replace(/\s+/g," ").slice(0,240),updated_at:new Date().toISOString(),status:"open"}).eq("id",conversation.id);
  await db.from("platform_audit_logs").insert({actor_id:user.id,action:start.success?"platform.email_conversation_started":"platform.email_conversation_replied",details:{conversation_id:conversation.id,recipient}});
  return Response.json({ok:true,conversationId:conversation.id,emailId:result.id||null});
 }
}}});
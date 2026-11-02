import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { signInboundEmailAttachments } from "@/lib/server/store-inbound-email-attachments";
import { createCustomerAttachmentLinks } from "@/lib/server/email-attachment-links";

const outgoingImageSchema=z.object({filename:z.string().trim().min(1).max(180),contentType:z.enum(["image/jpeg","image/png","image/webp"]),content:z.string().min(16).max(7_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/)});
const startSchema=z.object({action:z.literal("start"),customerName:z.string().trim().max(120).default(""),customerEmail:z.string().trim().email().max(320),subject:z.string().trim().min(1).max(180),bodyHtml:z.string().max(17980).default(""),attachments:z.array(outgoingImageSchema).max(3).default([])});
const replySchema=z.object({action:z.literal("reply"),conversationId:z.string().uuid(),bodyHtml:z.string().max(18000).default(""),attachments:z.array(outgoingImageSchema).max(3).default([])});
function esc(v:string){return v.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");}
function sanitize(input:string){return input.replace(/<(script|style|iframe|object|embed|form|svg|math)[^>]*>[\s\S]*?<\/\1\s*>/gi,"").replace(/<!--([\s\S]*?)-->/g,"").replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi,"").replace(/\s+(href|src)\s*=\s*(['"])\s*javascript:[\s\S]*?\2/gi,"").replace(/<(?!\/?(?:p|br|strong|b|em|i|u|ul|ol|li|blockquote|h[1-6]|a|img|span|div)\b)[^>]*>/gi,"").slice(0,18000);}
function plain(html:string){return html.replace(/<br\s*\/?\s*>/gi,"\n").replace(/<\/(p|div|li|blockquote|h[1-6])\s*>/gi,"\n").replace(/<[^>]+>/g," ").replace(/&nbsp;/gi," ").trim().slice(0,18000);}
async function authorize(request:Request){
 const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
 if(!token||token.length>4096)return null;
 const {data,error}=await db.auth.getUser(token);const user=data.user;if(error||!user)return null;
 const [roleResult,staffResult]=await Promise.all([
  db.from("user_roles").select("role").eq("user_id",user.id).in("role",["admin","support"]).limit(1),
  db.from("platform_staff").select("department,departments,permissions,active").eq("user_id",user.id).eq("active",true).maybeSingle()
 ]);
 const staff=staffResult.data as any;
 const allowed=Boolean(roleResult.data?.length||(staff&&(staff.department==="support"||staff.departments?.includes("support")||staff.permissions?.includes("support.manage"))));
 return allowed?user:null;
}
function base64ByteLength(value:string){const padding=value.endsWith("==")?2:value.endsWith("=")?1:0;return Math.max(0,Math.floor(value.length*3/4)-padding);}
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
 return {name:clean(meta.display_name||meta.full_name||meta.name||staff?.display_name||profile?.full_name||user.email?.split("@")[0]||"Équipe ElooGo",120),avatar,title:clean(staff?.email_title||settings?.email_default_title||"Équipe ElooGo",160),signoff:clean(staff?.email_signoff||settings?.email_default_signoff||"Cordialement,",160),logo};
}
function renderAttachments(value:any) {
 const files=Array.isArray(value)?value.filter((f:any)=>typeof f.filename==="string"):[];
 if(!files.length)return "";
 return '<div style="margin-top:12px;font-family:Georgia,Times New Roman,serif"><div style="font-size:12px;line-height:1.5;color:#202124;margin-bottom:3px">Pièces jointes</div>'+files.map((f:any)=>'<div style="font-size:13px;line-height:1.55;padding:1px 0">'+(typeof f.email_url==="string"?'<a href="'+esc(f.email_url)+'" style="color:#1a73e8;text-decoration:underline">'+esc(String(f.filename).slice(0,180))+'</a>':esc(String(f.filename).slice(0,180)))+'</div>').join("")+'</div>';
}
function renderThread(messages:any[], newestFirst=true, brandLogo="https://eloogo.app/icon-512.png"){
 return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:20px 12px;background:#fff;font-family:Georgia,serif;color:#202124"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:640px;margin:auto;border-collapse:collapse"><tr><td align="center" style="padding:0 0 22px"><img src="'+esc(brandLogo)+'" width="48" height="48" alt="ElooGo" style="display:block;width:48px;height:48px;object-fit:contain;border:0"></td></tr>'+(newestFirst?[...messages].reverse():messages).map(m=>{
  const fromTeam=m.sender_type==="eloogo";const name=esc(String(m.sender_name||"ElooGo").slice(0,120));const avatar=typeof m.sender_avatar_url==="string"&&/^https:\/\//i.test(m.sender_avatar_url)?m.sender_avatar_url:(fromTeam?"https://eloogo.app/avatars/eloogo-support.svg":"https://eloogo.app/avatars/business.svg");
  const raw=String(m.body_html||"");const body=raw.startsWith("[[ELOOGO_HTML_V1]]:")?raw.slice("[[ELOOGO_HTML_V1]]:".length):esc(m.body_text||"").replace(/\r?\n/g,"<br>"); const label=fromTeam?"ELOOGO":"CLIENT";
  const date=new Intl.DateTimeFormat("fr-FR",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",timeZone:"Africa/Porto-Novo"}).format(new Date(m.created_at));
  const signature=String(m.sender_signature||"").trim();
  const title=String(m.sender_title||"").trim();
  const signoff=String(m.sender_signoff||"Cordialement,").trim();
  const identityLine=[String(m.sender_name||"").trim(), title || signature]
    .filter((value,index,array)=>value && (index===0 || !value.toLocaleLowerCase().includes("eloogo") && value.toLocaleLowerCase()!==array[0]?.toLocaleLowerCase()))
    .join(" | ");
  const signatureBlock=fromTeam?'<div style="padding-top:22px;font:14px/1.7 Georgia,Times New Roman,serif;color:#202124"><div style="margin:0 0 5px 0;font-weight:400;color:inherit">'+esc(signoff)+'</div><div style="margin:0;font-weight:400;color:inherit">'+esc(identityLine||name)+'</div></div>':"";
  return '<tr><td colspan="2" style="padding:16px 0 14px;border-top:1px solid #e4e7ec"></td></tr><tr><td width="54" valign="top" style="width:54px;padding:0 14px 0 0"><img src="'+esc(avatar)+'" width="42" height="42" alt="" style="display:block;width:42px;height:42px;border-radius:12px;object-fit:cover;border:1px solid #e4e7ec;background:#f8fafc"></td><td valign="top"><div style="font:13px/1.5 Georgia,Times New Roman,serif;color:#202124"><strong>'+name+'</strong> <span style="font:11px Georgia,Times New Roman,serif;color:#667085;text-transform:uppercase">('+label+')</span></div><div style="font:11px Georgia,Times New Roman,serif;color:#667085;padding:2px 0 9px">'+esc(date)+' GMT+1</div><div style="font:14px/1.7 Georgia,Times New Roman,serif;color:#202124;overflow-wrap:anywhere">'+body+'</div>'+renderAttachments(m.attachments)+signatureBlock+'</td></tr>';
 }).join("")+'</table></body></html>';
}
export const Route=createFileRoute("/api/internal/platform-customer-email")({server:{handlers:{
 GET:async({request})=>{
  const user=await authorize(request);if(!user)return Response.json({error:"Accès réservé à l’équipe ElooGo."},{status:403});
  const id=new URL(request.url).searchParams.get("conversationId");
  if(id){const {data:conversation,error}=await db.from("platform_customer_email_conversations").select("*").eq("id",id).maybeSingle();if(error||!conversation)return Response.json({error:"Conversation introuvable."},{status:404});const {data:messages,error:me}=await db.from("platform_customer_email_messages").select("*").eq("conversation_id",id).order("created_at",{ascending:true}).limit(200);if(me)return Response.json({error:"Impossible de charger les messages."},{status:500});const enriched=await Promise.all((messages||[]).map(async (message:any)=>({...message,attachments:await signInboundEmailAttachments(message.attachments)})));
  return Response.json({conversation,messages:enriched,emailHtml:renderThread(await createCustomerAttachmentLinks(messages||[],"platform"),false,await platformEmailLogo())});}
  const {data,error}=await db.from("platform_customer_email_conversations").select("id,customer_name,customer_email,subject,status,last_message_at,last_message_preview,created_at").order("last_message_at",{ascending:false}).limit(500);
  if(error)return Response.json({error:"Impossible de charger la boîte e-mail."},{status:500});return Response.json({conversations:data||[]});
 },
 POST:async({request})=>{
  const user=await authorize(request);if(!user)return Response.json({error:"Accès réservé à l’équipe ElooGo."},{status:403});
  const payload=await request.json().catch(()=>null);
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
   const {data,error}=await db.from("platform_customer_email_conversations").insert({customer_name:start.data.customerName,customer_email:recipient,subject,created_by:user.id}).select("*").single();
   if(error||!data)return Response.json({error:"Impossible de créer la conversation."},{status:500});
   conversation=data;
  }else{
   const {data,error}=await db.from("platform_customer_email_conversations").select("*").eq("id",reply.data.conversationId).maybeSingle();
   if(error||!data)return Response.json({error:"Conversation introuvable."},{status:404});
   if(data.status!=="open")return Response.json({error:"Cette conversation est clôturée."},{status:409});
   conversation=data;recipient=data.customer_email;subject=data.subject;
  }
  const {data:message,error:insertError}=await db.from("platform_customer_email_messages").insert({conversation_id:conversation.id,sender_id:user.id,sender_type:"eloogo",sender_name:identity.name,sender_avatar_url:identity.avatar,sender_signature:identity.title,sender_title:identity.title,sender_signoff:identity.signoff,body_html:"[[ELOOGO_HTML_V1]]:"+html,body_text:text||"Image jointe",attachments:imageFiles.map((file:any)=>({id:crypto.randomUUID(),filename:file.filename,content_type:file.contentType,size:base64ByteLength(file.content),is_image:true,sent_as_email:true})),delivery_status:"pending"}).select("*").single();
  if(insertError||!message)return Response.json({error:"Impossible d’enregistrer le message."},{status:500});
  const {data:history}=await db.from("platform_customer_email_messages").select("*").eq("conversation_id",conversation.id).order("created_at",{ascending:true}).limit(200);
  const thread=history||[message];
  const emailThread=await createCustomerAttachmentLinks(thread,"platform");
  const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"eloogo-platform-email-"+message.id},body:JSON.stringify({from:"ElooGo <"+from+">",to:[recipient],reply_to:"platform+"+conversation.id+"@eloogo.app",subject,html:renderThread(emailThread,true,identity.logo),text:thread.map((m:any)=>m.sender_name+"\n"+m.body_text).join("\n\n------------------------------\n\n"),attachments:imageFiles.map((file:any)=>({filename:file.filename,content:file.content,content_type:file.contentType})),headers:{"X-ElooGo-Platform-Conversation-ID":conversation.id}}),signal:AbortSignal.timeout(15000)});
  const result=await response.json().catch(()=>({})) as any;
  if(!response.ok){await db.from("platform_customer_email_messages").update({delivery_status:"failed",delivery_error:String(result.message||"Échec Resend").slice(0,500)}).eq("id",message.id);return Response.json({error:"Message enregistré, mais l’envoi de l’e-mail a échoué : "+String(result.message||"erreur du fournisseur").slice(0,240)},{status:502});}
  await db.from("platform_customer_email_messages").update({delivery_status:"sent",resend_email_id:result.id||null}).eq("id",message.id);
  await db.from("platform_customer_email_conversations").update({last_message_at:new Date().toISOString(),last_message_preview:text.replace(/\s+/g," ").slice(0,240),updated_at:new Date().toISOString(),status:"open"}).eq("id",conversation.id);
  await db.from("platform_audit_logs").insert({actor_id:user.id,action:start.success?"platform.email_conversation_started":"platform.email_conversation_replied",details:{conversation_id:conversation.id,recipient}});
  return Response.json({ok:true,conversationId:conversation.id,emailId:result.id||null});
 }
}}});
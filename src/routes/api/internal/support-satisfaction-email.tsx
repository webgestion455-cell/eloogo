import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { authorizePlatformSupport } from "@/lib/server/authorization";

const adminDb=db as any;
const schema=z.object({conversationId:z.string().uuid().optional(),publicConversationId:z.string().uuid().optional()}).refine(v=>Boolean(v.conversationId)!==Boolean(v.publicConversationId));
function randomToken(){const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);return Array.from(bytes).map(x=>x.toString(16).padStart(2,"0")).join("");}
async function tokenHash(value:string){const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");}
function esc(value:string){return value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");}

export const Route=createFileRoute("/api/internal/support-satisfaction-email")({
 server:{handlers:{POST:async({request})=>{
  const bearer=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
  if(!bearer||bearer.length>4096)return Response.json({error:"Authentification requise."},{status:401});
  const {data:authData,error:authError}=await db.auth.getUser(bearer),user=authData.user;
  if(authError||!user)return Response.json({error:"Session invalide."},{status:401});
  if(!(await authorizePlatformSupport(db,user.id,bearer)))return Response.json({error:"Accès réservé au support ElooGo."},{status:403});
  const parsed=schema.safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return Response.json({error:"Demande de satisfaction invalide."},{status:400});
  const {conversationId,publicConversationId}=parsed.data;
  let recipient="",recipientName="Client",subject="Votre expérience avec ElooGo";
  if(conversationId){
   const {data:conversation,error}=await db.from("eloogo_support_conversations").select("id,tenant_id,subject,status").eq("id",conversationId).maybeSingle();
   if(error||!conversation||conversation.status!=="resolved")return Response.json({error:"La conversation doit être clôturée avant l’envoi."},{status:409});
   const {data:tenant,error:tenantError}=await db.from("tenants").select("id,name,email,created_by").eq("id",conversation.tenant_id).maybeSingle();
   if(tenantError||!tenant)return Response.json({error:"Entreprise introuvable."},{status:404});
   recipient=String(tenant.email||"").trim().toLowerCase();recipientName=String(tenant.name||"Client");subject=String(conversation.subject||subject);
   if(!recipient&&tenant.created_by){const {data}=await db.auth.admin.getUserById(tenant.created_by);recipient=String(data.user?.email||"").trim().toLowerCase();}
  }else{
   const {data:conversation,error}=await db.from("eloogo_public_support_conversations").select("id,visitor_name,visitor_email,subject,status").eq("id",publicConversationId).maybeSingle();
   if(error||!conversation||conversation.status!=="resolved")return Response.json({error:"La conversation doit être clôturée avant l’envoi."},{status:409});
   recipient=String(conversation.visitor_email||"").trim().toLowerCase();recipientName=String(conversation.visitor_name||"Client");subject=String(conversation.subject||subject);
  }
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)||recipient.length>320)return Response.json({error:"Aucune adresse e-mail valide n’est configurée pour ce client."},{status:422});
  let existingQuery=adminDb.from("eloogo_support_satisfaction_surveys").select("id");
  existingQuery=conversationId?existingQuery.eq("conversation_id",conversationId):existingQuery.eq("public_conversation_id",publicConversationId);
  const {data:existing}=await existingQuery.maybeSingle();
  if(existing)return Response.json({error:"Une invitation de satisfaction existe déjà pour cette demande."},{status:409});
  const token=randomToken(),hash=await tokenHash(token);
  const {data:survey,error:insertError}=await adminDb.from("eloogo_support_satisfaction_surveys").insert({
   conversation_id:conversationId||null,public_conversation_id:publicConversationId||null,token_hash:hash,
   recipient_email:recipient,recipient_name:recipientName.slice(0,100),subject:subject.slice(0,180),
  }).select("id").single();
  if(insertError||!survey)return Response.json({error:"Impossible de créer l’invitation de satisfaction."},{status:500});
  const apiKey=process.env.RESEND_API_KEY,from=(process.env.EMAIL_FROM||"support@eloogo.app").trim();
  if(!apiKey||!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(from)){await adminDb.from("eloogo_support_satisfaction_surveys").delete().eq("id",survey.id);return Response.json({error:"L’envoi d’e-mails n’est pas configuré."},{status:503});}
  const link="https://eloogo.app/support-satisfaction/"+token;
  const {data:brandSettings}=await db.from("platform_settings").select("email_brand_logo_url,email_default_title,email_default_signoff").eq("id",1).maybeSingle();
  const logo=typeof brandSettings?.email_brand_logo_url==="string"&&/^https:\/\//i.test(brandSettings.email_brand_logo_url)?brandSettings.email_brand_logo_url:"https://eloogo.app/icon-512.png";
  const senderTitle=String(brandSettings?.email_default_title||"Équipe ElooGo").slice(0,120);
  const signoff=String(brandSettings?.email_default_signoff||"Cordialement,").slice(0,120);
  const html='<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;padding:28px 14px;background:#fff;color:#202124;font-family:Georgia,Times New Roman,serif"><main style="max-width:560px;margin:auto"><p style="text-align:center;margin:0 0 26px"><img src="'+esc(logo)+'" width="52" height="52" alt="ElooGo" style="width:52px;height:52px;object-fit:contain"></p><h1 style="font-size:22px;line-height:1.35;font-weight:600">Bonjour '+esc(recipientName)+',</h1><p style="font-size:15px;line-height:1.7">Votre demande « '+esc(subject.slice(0,180))+' » a été clôturée. Pour nous aider à améliorer notre accompagnement, pourriez-vous partager votre avis ?</p><p style="margin:28px 0"><a href="'+esc(link)+'" style="display:inline-block;padding:13px 22px;border-radius:7px;background:#6d4aff;color:#fff;text-decoration:none;font-family:Arial,sans-serif;font-weight:700">Évaluer mon expérience</a></p><p style="font-size:12px;line-height:1.6;color:#667085">Ce lien est personnel et valable 30 jours. Une seule réponse peut être envoyée.</p><p style="margin-top:28px;font-size:14px;line-height:1.7">'+esc(signoff)+'<br/>'+esc(senderTitle)+'<br/>ElooGo</p></main></body></html>';
  let response:Response;
  try {
   response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json"},body:JSON.stringify({from:"ElooGo Support <"+from+">",to:[recipient],subject:"ElooGo | Votre avis sur notre assistance",html,text:"Bonjour "+recipientName+", votre demande a été clôturée. Partagez votre avis : "+link+" (lien valable 30 jours).",headers:{"X-ElooGo-Survey-ID":survey.id}})});
  } catch {
   await adminDb.from("eloogo_support_satisfaction_surveys").delete().eq("id",survey.id);
   return Response.json({error:"Le service d’e-mail est momentanément indisponible."},{status:502});
  }
  if(!response.ok){await adminDb.from("eloogo_support_satisfaction_surveys").delete().eq("id",survey.id);return Response.json({error:"Resend a refusé l’envoi de l’invitation."},{status:502});}
  const result=await response.json().catch(()=>({}));
  return Response.json({ok:true,sent:true,emailId:result.id||null});
 }}}
});

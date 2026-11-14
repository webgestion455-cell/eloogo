import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { authorizePlatformSupport } from "@/lib/server/authorization";

const schema=z.object({
  token:z.string().min(32).max(128),
  conversationId:z.string().uuid().optional(),
  publicConversationId:z.string().uuid().optional(),
}).refine(v=>Boolean(v.conversationId)!==Boolean(v.publicConversationId));
async function tokenHash(value:string){
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");
}
function esc(value:string){return value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");}

export const Route=createFileRoute("/api/internal/support-satisfaction-email")({
  server:{handlers:{POST:async({request})=>{
    const bearer=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
    if(!bearer||bearer.length>4096)return Response.json({error:"Authentification requise."},{status:401});
    const {data:authData,error:authError}=await db.auth.getUser(bearer);
    const user=authData.user;
    if(authError||!user)return Response.json({error:"Session invalide."},{status:401});
    if(!(await authorizePlatformSupport(db,user.id,bearer)))return Response.json({error:"Accès réservé au support ElooGo."},{status:403});
    const parsed=schema.safeParse(await request.json().catch(()=>null));
    if(!parsed.success)return Response.json({error:"Demande de satisfaction invalide."},{status:400});
    const value=parsed.data,hash=await tokenHash(value.token);
    let query=db.from("eloogo_support_satisfaction_surveys").select("id,recipient_email,recipient_name,subject,expires_at,submitted_at");
    query=value.conversationId?query.eq("conversation_id",value.conversationId):query.eq("public_conversation_id",value.publicConversationId);
    const {data:survey,error:surveyError}=await query.eq("token_hash",hash).maybeSingle();
    if(surveyError||!survey)return Response.json({error:"Invitation de satisfaction introuvable."},{status:404});
    if(survey.submitted_at||new Date(survey.expires_at).getTime()<=Date.now())return Response.json({error:"Cette invitation n’est plus valide."},{status:410});
    const apiKey=process.env.RESEND_API_KEY;
    const from=(process.env.EMAIL_FROM||"support@eloogo.app").trim();
    if(!apiKey||!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(from))return Response.json({error:"L’envoi d’e-mails n’est pas configuré."},{status:503});
    const link="https://eloogo.app/support-satisfaction/"+encodeURIComponent(value.token);
    const name=String(survey.recipient_name||"Client").slice(0,100);
    const subject="ElooGo | Votre avis sur notre assistance";
    const html='<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;padding:28px 14px;background:#fff;color:#202124;font-family:Arial,sans-serif"><main style="max-width:560px;margin:auto"><p style="font-size:12px;letter-spacing:3px;font-weight:700;color:#6d4aff">ELOOGO</p><h1 style="font-size:22px;line-height:1.35">Bonjour '+esc(name)+',</h1><p style="font-size:15px;line-height:1.7">Votre demande « '+esc(String(survey.subject||"Assistance ElooGo").slice(0,180))+' » a été clôturée. Pour nous aider à améliorer notre accompagnement, pourriez-vous partager votre avis ?</p><p style="margin:28px 0"><a href="'+esc(link)+'" style="display:inline-block;padding:13px 22px;border-radius:7px;background:#6d4aff;color:#fff;text-decoration:none;font-weight:700">Évaluer mon expérience</a></p><p style="font-size:12px;line-height:1.6;color:#667085">Ce lien est personnel et valable 30 jours. Une seule réponse peut être envoyée.</p><p style="margin-top:28px;font-size:13px;line-height:1.6">Merci,<br/>L’équipe ElooGo</p></main></body></html>';
    const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json"},body:JSON.stringify({from:"ElooGo Support <"+from+">",to:[survey.recipient_email],subject,html,text:"Bonjour "+name+", votre demande a été clôturée. Partagez votre avis : "+link+" (lien valable 30 jours).",headers:{"X-ElooGo-Survey-ID":survey.id}})});
    if(!response.ok)return Response.json({error:"Resend a refusé l’envoi de l’invitation."},{status:502});
    const result=await response.json().catch(()=>({}));
    return Response.json({ok:true,sent:true,emailId:result.id||null});
  }}}
});

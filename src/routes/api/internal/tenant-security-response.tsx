import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

const responseSchema=z.object({
 caseId:z.string().uuid(),
 answers:z.record(z.string(),z.string().trim().max(2000)).refine(value=>Object.values(value).some(answer=>answer.length>=10),"Réponse trop courte."),
 supportingUrl:z.string().trim().max(1000).optional().or(z.literal("")),
});
async function authorizeTenant(request:Request){
 const token=(request.headers.get("authorization")||"").replace(/^Bearer\\s+/i,"").trim();
 if(!token||token.length>4096)return null;
 const {data,error}=await db.auth.getUser(token);
 if(error||!data.user)return null;
 const [{data:owned,error:ownerError},{data:members,error:memberError}]=await Promise.all([
  db.from("tenants").select("id,created_by").eq("created_by",data.user.id),
  db.from("tenant_members").select("tenant_id,role").eq("user_id",data.user.id),
 ]);
 if(ownerError||memberError)return null;
 const allowed=new Set<string>((owned||[]).map((row:any)=>row.id));
 for(const row of members||[])if(["owner","admin","administrator","manager"].includes(String(row.role).toLowerCase()))allowed.add(row.tenant_id);
 return allowed.size?{user:data.user,tenantIds:[...allowed]}:null;
}
function error(message:string,status=400){return Response.json({error:message},{status});}
export const Route=createFileRoute("/api/internal/tenant-security-response")({
 server:{handlers:{
  GET:async({request})=>{
   const actor=await authorizeTenant(request);if(!actor)return error("Accès réservé aux administrateurs de l’espace.",403);
   const {data:cases,error:queryError}=await db.from("tenant_email_security_cases")
    .select("id,tenant_id,severity,status,detection_rule,reasons,evidence,subject,created_at")
    .in("tenant_id",actor.tenantIds).eq("status","awaiting_information").order("created_at",{ascending:false}).limit(50);
   if(queryError)return error("Impossible de charger les demandes de sécurité.",500);
   const {data:responses,error:responseError}=await db.from("tenant_email_security_responses").select("case_id").in("tenant_id",actor.tenantIds);
   if(responseError)return error("Impossible de vérifier les réponses déjà envoyées.",500);
   const submitted=new Set((responses||[]).map((row:any)=>row.case_id));
   return Response.json({cases:(cases||[]).filter((item:any)=>!submitted.has(item.id))});
  },
  POST:async({request})=>{
   const actor=await authorizeTenant(request);if(!actor)return error("Accès réservé aux administrateurs de l’espace.",403);
   const parsed=responseSchema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return error("Veuillez compléter les réponses demandées.");
   const {caseId,answers,supportingUrl}=parsed.data;
   const {data:securityCase,error:caseError}=await db.from("tenant_email_security_cases").select("id,tenant_id,status").eq("id",caseId).in("tenant_id",actor.tenantIds).maybeSingle();
   if(caseError||!securityCase)return error("Demande introuvable pour cet espace.",404);
   if(securityCase.status!=="awaiting_information")return error("Cette demande n’attend plus de réponse.",409);
   if(supportingUrl){
    try{const url=new URL(supportingUrl);if(!["https:","http:"].includes(url.protocol))return error("Le lien justificatif doit être une adresse HTTP ou HTTPS.");}
    catch{return error("Le lien justificatif est invalide.");}
   }
   const {error:insertError}=await db.from("tenant_email_security_responses").insert({
    case_id:caseId,tenant_id:securityCase.tenant_id,submitted_by:actor.user.id,answers,supporting_url:supportingUrl||null
   });
   if(insertError)return error(insertError.code==="23505"?"Une réponse a déjà été transmise pour ce dossier.":"Impossible d’enregistrer votre réponse.",insertError.code==="23505"?409:500);
   const {error:updateError}=await db.from("tenant_email_security_cases").update({
    status:"under_review",updated_at:new Date().toISOString(),decision_note:"Réponse de l’entreprise reçue et transmise à l’équipe ElooGo pour examen."
   }).eq("id",caseId);
   if(updateError){await db.from("tenant_email_security_responses").delete().eq("case_id",caseId);return error("Votre réponse n’a pas pu être finalisée. Réessayez.",500);}
   const [{data:admins},{data:securityStaff}]=await Promise.all([
    db.from("user_roles").select("user_id").eq("role","admin"),
    db.from("platform_staff").select("user_id").eq("active",true).overlaps("permissions",["security.manage","compliance.manage"]),
   ]);
   const recipients=[...new Set([...(admins||[]).map((row:any)=>row.user_id),...(securityStaff||[]).map((row:any)=>row.user_id)])];
   if(recipients.length)await db.from("platform_notifications").insert(recipients.map(user_id=>({
    user_id,event_key:"tenant_security_response_received",title:"Réponse reçue — dossier de sécurité",
    body:"Une entreprise a transmis les informations demandées. Le dossier est prêt pour un nouvel examen.",
    action_url:"/support"
   })));
   return Response.json({ok:true});
  }
 }}
});

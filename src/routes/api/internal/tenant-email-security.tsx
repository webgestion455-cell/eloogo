import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { authorizePlatformSupport } from "@/lib/server/authorization";

const decisionSchema=z.object({
  caseType:z.enum(["tenant_case","tenant_control","platform_event","brand_request"]).default("tenant_case"),
  caseId:z.string().uuid(),
  status:z.enum(["under_review","awaiting_information","reinstated","restricted","closed","confirmed","dismissed","approved","rejected","revoked"]),
  note:z.string().trim().max(2000).default(""),
});
async function authorize(request:Request){
  const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
  if(!token||token.length>4096)return null;
  const {data,error}=await db.auth.getUser(token);
  if(error||!data.user)return null;
  const [{data:roles,error:rolesError},{data:staff,error:staffError}]=await Promise.all([
    db.from("user_roles").select("role").eq("user_id",data.user.id),
    db.from("platform_staff").select("user_id,department,departments,permissions,active").eq("user_id",data.user.id).eq("active",true).maybeSingle(),
  ]);
  if(rolesError||staffError)return null;
  const hasAdminRole=(roles||[]).some((row:any)=>row.role==="admin");
  const isSecurity=!!staff&&(staff.active===true)&&(staff.permissions||[]).includes("security.manage");
  if(!hasAdminRole&&!isSecurity)return null;
  if(hasAdminRole&&!(await authorizePlatformSupport(db,data.user.id,token)))return null;
  return {user:data.user,isAdmin:hasAdminRole,isSupport:false,isSecurity};
}
function responseError(message:string,status=400){return Response.json({error:message},{status});}
async function notifyTenantOwner(tenantId:string,eventKey:string,title:string,body:string,caseId:string){
 const {data:tenant}=await db.from("tenants").select("name,slug,created_by,email").eq("id",tenantId).maybeSingle();
 if(!tenant?.created_by)return;
 await db.from("notifications").insert({
  tenant_id:tenantId,user_id:tenant.created_by,recipient_email:tenant.email||null,recipient_name:tenant.name,
  event_key:eventKey,title,body,action_url:"/app/"+(tenant.slug||"dashboard")+"/settings",entity_type:"tenant_email_security_case",entity_id:caseId
 });
}
export const Route=createFileRoute("/api/internal/tenant-email-security")({
 server:{handlers:{
  GET:async({request})=>{
   const actor=await authorize(request);
   if(!actor)return responseError("Accès réservé à l’équipe autorisée ElooGo.",403);
   const [cases,events,brands,controls,agents,responses]=await Promise.all([
    db.from("tenant_email_security_cases").select("id,tenant_id,owner_email,severity,status,detection_rule,reasons,sender_identity,recipient,subject,body_excerpt,evidence,decision,decision_note,created_at,updated_at,reviewed_at,assigned_to,assigned_department,assignment_updated_at,tenants(name,slug,status)").order("created_at",{ascending:false}).limit(200),
    db.from("platform_security_events").select("id,source,severity,status,detection_rule,sender_identity,recipient,subject,body_excerpt,reasons,evidence,decision,decision_note,created_at,updated_at,reviewed_by,reviewed_at,assigned_to,assigned_department,assignment_updated_at").order("created_at",{ascending:false}).limit(200),
    db.from("platform_brand_authorization_requests").select("id,tenant_id,brand_name,relationship_type,authorized_domains,proof_url,details,status,decision_note,created_at,updated_at,reviewed_by,reviewed_at,tenants(name,slug)").order("created_at",{ascending:false}).limit(200),
    db.from("tenant_email_security_controls").select("tenant_id,status,reason,updated_at,review_due_at,tenants(name,slug,status)").order("updated_at",{ascending:false}).limit(500),
    db.from("platform_staff").select("user_id,display_name,email_title,departments,permissions").eq("active",true).overlaps("permissions",["security.manage","compliance.manage"]).order("display_name"),
    db.from("tenant_email_security_responses").select("case_id,answers,supporting_url,submitted_at,submitted_by").order("submitted_at",{ascending:false}),
   ]);
   const failed=[cases,events,brands,controls,agents,responses].find((result)=>result.error);
   if(failed?.error){console.error("[tenant-email-security] queue load failed",failed.error.message);return responseError("Impossible de charger la file de sécurité. Réessayez.",500);}
   return Response.json({cases:(cases.data||[]).map((item:any)=>({...item,response:(responses.data||[]).find((response:any)=>response.case_id===item.id)||null})),platformEvents:events.data||[],brandRequests:brands.data||[],controls:controls.data||[],agents:agents.data||[],permissions:{canMakeFinalDecision:actor.isAdmin,canReview:true,canAssign:actor.isAdmin}});
  },
  POST:async({request})=>{
   const actor=await authorize(request);
   if(!actor)return responseError("Accès réservé à l’équipe autorisée ElooGo.",403);
   const body=await request.json().catch(()=>null);
   if(body?.action==="assign"){
    if(!actor.isAdmin)return responseError("Seul le Super Admin peut affecter un dossier à un agent.",403);
    const assignment=z.object({caseType:z.enum(["tenant_case","platform_event"]),caseId:z.string().uuid(),assigneeId:z.string().uuid().nullable(),department:z.enum(["security","compliance"]),note:z.string().trim().max(1000).default("")}).safeParse(body);
    if(!assignment.success)return responseError("Affectation invalide.");
    if(assignment.data.assigneeId){
     const {data:target,error:targetError}=await db.from("platform_staff").select("user_id").eq("user_id",assignment.data.assigneeId).eq("active",true).overlaps("permissions",["security.manage","compliance.manage"]).maybeSingle();
     if(targetError||!target)return responseError("Cet agent n’est pas habilité pour le Centre de sécurité.",403);
    }
    const table=assignment.data.caseType==="tenant_case"?"tenant_email_security_cases":"platform_security_events";
    const {data:previous,error:readError}=await db.from(table).select("assigned_to").eq("id",assignment.data.caseId).maybeSingle();
    if(readError||!previous)return responseError("Dossier introuvable.",404);
    const {error:updateError}=await db.from(table).update({assigned_to:assignment.data.assigneeId,assigned_department:assignment.data.department,assignment_updated_at:new Date().toISOString(),updated_at:new Date().toISOString(),...(assignment.data.caseType==="platform_event"?{updated_by:actor.user.id}:{})}).eq("id",assignment.data.caseId);
    if(updateError)return responseError("Impossible d’enregistrer l’affectation.",500);
    await db.from("platform_security_assignment_events").insert({case_type:assignment.data.caseType,case_id:assignment.data.caseId,actor_id:actor.user.id,previous_assignee:previous.assigned_to,new_assignee:assignment.data.assigneeId,department:assignment.data.department,note:assignment.data.note});
    await db.from("platform_audit_logs").insert({actor_id:actor.user.id,action:"platform.security_case_assigned",details:{case_type:assignment.data.caseType,case_id:assignment.data.caseId,assignee_id:assignment.data.assigneeId,department:assignment.data.department}});
    return Response.json({ok:true,action:"assign"});
   }
   const parsed=decisionSchema.safeParse(body);
   if(!parsed.success)return responseError("Action de sécurité invalide.");
   const {caseType,caseId,status,note}=parsed.data;
   const now=new Date().toISOString();
   let tenantId:string|null=null;
   if(caseType==="tenant_control"){
    if(!actor.isAdmin&&!(actor.isSecurity&&status==="reinstated"))return responseError("Le rétablissement est réservé au service Cybersécurité habilité ou au Super Admin.",403);
    if(!["reinstated","restricted"].includes(status))return responseError("Décision non applicable à une restriction.");
    if(!note.trim())return responseError("Une justification est obligatoire pour modifier une restriction.");
    const {data:row,error}=await db.from("tenant_email_security_controls").select("tenant_id,status,reason").eq("tenant_id",caseId).maybeSingle();
    if(error||!row)return responseError("Restriction introuvable.",404);
    tenantId=row.tenant_id;
    const nextStatus=status==="reinstated"?"active":"suspended";
    const {error:updateError}=await db.from("tenant_email_security_controls").update({status:nextStatus,reason:note||null,updated_at:now,updated_by:actor.user.id,review_due_at:null}).eq("tenant_id",row.tenant_id);
    if(updateError)return responseError("Impossible de mettre à jour la restriction.",500);
    await db.from("platform_audit_logs").insert({actor_id:actor.user.id,action:"platform.email_security_tenant_control_"+status,details:{tenant_id:tenantId,previous_status:row.status,note:note.slice(0,500)}});
    return Response.json({ok:true,caseType,status});
   }else if(caseType==="tenant_case"){
    if(!["under_review","awaiting_information","reinstated","restricted","closed"].includes(status))return responseError("Décision non applicable à ce dossier.");
    if(!actor.isAdmin&&!(actor.isSecurity&&status==="reinstated")&&!["under_review","awaiting_information"].includes(status))return responseError("Seul le service Cybersécurité habilité ou le Super Admin peut rétablir les envois.",403);
    if(["reinstated","restricted","closed"].includes(status)&&!note.trim())return responseError("Une justification est obligatoire pour toute décision finale.",400);
    const {data:row,error}=await db.from("tenant_email_security_cases").select("id,tenant_id,owner_email").eq("id",caseId).maybeSingle();
    if(error||!row)return responseError("Dossier introuvable.",404);
    tenantId=row.tenant_id;
    const decision=(actor.isAdmin||actor.isSecurity&&status==="reinstated")&&["reinstated","restricted","closed"].includes(status)?status:null;
    const {error:updateError}=await db.from("tenant_email_security_cases").update({status,decision,decision_note:note||null,reviewed_by:actor.user.id,reviewed_at:now,updated_at:now}).eq("id",caseId);
    if(updateError)return responseError("Impossible d’enregistrer l’action.",500);
    if((actor.isAdmin||actor.isSecurity&&status==="reinstated")&&["reinstated","restricted"].includes(status)){
     const controlStatus=status==="reinstated"?"active":status==="restricted"?"suspended":"restricted";
     const {error:controlError}=await db.from("tenant_email_security_controls").upsert({tenant_id:row.tenant_id,status:controlStatus,reason:note||("Examen de sécurité : "+status),updated_at:now,updated_by:actor.user.id,review_due_at:status==="awaiting_information"?new Date(Date.now()+7*86400000).toISOString():null},{onConflict:"tenant_id"});
     if(controlError)return responseError("Action enregistrée, mais la politique d’envoi n’a pas pu être mise à jour.",500);
    }
    if(row.owner_email)await notifyTenantOwner(row.tenant_id,"tenant_email_security_"+status,status==="reinstated"?"Envois e-mail rétablis":status==="awaiting_information"?"Informations complémentaires demandées":"Mise à jour de votre examen de sécurité",note||(status==="reinstated"?"Après examen, ElooGo a rétabli vos envois e-mail.":"L’équipe ElooGo a mis à jour l’examen de sécurité de vos envois."),caseId);
   }else if(caseType==="platform_event"){
    if(!["under_review","awaiting_information","confirmed","dismissed","closed"].includes(status))return responseError("Décision non applicable à cet événement.");
    if(!actor.isAdmin&&!["under_review","awaiting_information"].includes(status))return responseError("Les décisions finales restent réservées au Super Admin.",403);
    const {data:row,error}=await db.from("platform_security_events").select("id").eq("id",caseId).maybeSingle();
    if(error||!row)return responseError("Événement introuvable.",404);
    const {error:updateError}=await db.from("platform_security_events").update({status,decision:actor.isAdmin&&["confirmed","dismissed","closed"].includes(status)?status:null,decision_note:note||null,reviewed_by:actor.user.id,reviewed_at:now,updated_by:actor.user.id,updated_at:now}).eq("id",caseId);
    if(updateError)return responseError("Impossible d’enregistrer la décision.",500);
   }else{
    if(!["under_review","awaiting_information","approved","rejected","revoked"].includes(status))return responseError("Décision non applicable à cette demande.");
    if(!actor.isAdmin&&!["under_review","awaiting_information"].includes(status))return responseError("Seul le Super Admin peut approuver ou refuser une autorisation de marque.",403);
    const {data:row,error}=await db.from("platform_brand_authorization_requests").select("id,tenant_id,brand_name,status").eq("id",caseId).maybeSingle();
    if(error||!row)return responseError("Demande d’autorisation introuvable.",404);
    if(row.status==="approved"&&status!=="approved"&&status!=="revoked")return responseError("Une autorisation active ne peut être suspendue que par une décision de révocation du Super Admin.",403);
    if(row.status==="approved"&&!actor.isAdmin&&status!=="approved")return responseError("Seul le Super Admin peut modifier une autorisation déjà accordée.",403);
    const {error:updateError}=await db.from("platform_brand_authorization_requests").update({status,decision_note:note||null,reviewed_by:actor.user.id,reviewed_at:now,updated_at:now}).eq("id",caseId);
    if(updateError)return responseError(updateError.code==="23505"?"Une autorisation active existe déjà pour cette marque et cet espace.":"Impossible d’enregistrer la décision.",updateError.code==="23505"?409:500);
    tenantId=row.tenant_id;
    if(["approved","rejected","revoked","awaiting_information"].includes(status)){
     const title=status==="approved"?"Autorisation de marque approuvée":status==="rejected"?"Demande d’autorisation refusée":status==="revoked"?"Autorisation de marque retirée":"Informations complémentaires demandées";
     const body=note||(status==="approved"?"ElooGo a vérifié vos justificatifs et autorise l’usage de cette marque dans le périmètre déclaré.":status==="rejected"?"La demande n’a pas été approuvée. Consultez le motif et contactez le support si vous souhaitez la contester.":"L’équipe ElooGo a mis à jour votre demande d’autorisation.");
     await notifyTenantOwner(row.tenant_id,"tenant_brand_authorization_"+status,title,body,caseId);
    }
   }
   await db.from("platform_audit_logs").insert({actor_id:actor.user.id,action:"platform.email_security_"+caseType+"_"+status,details:{case_id:caseId,tenant_id:tenantId,note:note.slice(0,500),actor_type:actor.isAdmin?"admin":"security_reviewer"}});
   return Response.json({ok:true,caseType,status});
  }
 }}
});

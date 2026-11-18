import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { authorizePlatformSupport } from "@/lib/server/authorization";

const decisionSchema=z.object({
  caseId:z.string().uuid(),
  status:z.enum(["under_review","awaiting_information","reinstated","restricted","closed"]),
  note:z.string().trim().max(2000).default(""),
});

async function authorize(request:Request){
  const token=(request.headers.get("authorization")||"").replace(/^Bearer\\s+/i,"").trim();
  if(!token||token.length>4096)return null;
  const {data,error}=await db.auth.getUser(token);
  if(error||!data.user)return null;
  const [{data:roles},{data:staff}]=await Promise.all([
    db.from("user_roles").select("role").eq("user_id",data.user.id),
    db.from("platform_staff").select("user_id,department,departments,permissions,active").eq("user_id",data.user.id).eq("active",true).maybeSingle(),
  ]);
  const hasAdminRole=(roles||[]).some((row:any)=>row.role==="admin");
  // Reuse the platform authorization guard: Super Admin requires AAL2 and support
  // access must come from an active staff record with the proper department/permission.
  const platformAllowed=await authorizePlatformSupport(db,data.user.id,token);
  if(!platformAllowed)return null;
  const isAdmin=hasAdminRole;
  const isSupport=!!staff&&(staff.department==="support"||staff.department==="product"||(staff.departments||[]).includes("support")||(staff.departments||[]).includes("product")||(staff.permissions||[]).includes("support.manage"));
  return isAdmin||isSupport?{user:data.user,isAdmin,isSupport}:null;
}

export const Route=createFileRoute("/api/internal/tenant-email-security")({
  server:{handlers:{
    GET:async({request})=>{
      const actor=await authorize(request);
      if(!actor)return Response.json({error:"Accès réservé à l’équipe autorisée ElooGo."},{status:403});
      const url=new URL(request.url);
      const status=url.searchParams.get("status");
      let query=db.from("tenant_email_security_cases")
        .select("id,tenant_id,owner_email,severity,status,detection_rule,reasons,sender_identity,recipient,subject,body_excerpt,evidence,decision,decision_note,created_at,updated_at,reviewed_at,tenants(name,slug,status)")
        .order("created_at",{ascending:false}).limit(200);
      if(status&&["open","under_review","awaiting_information","reinstated","restricted","closed"].includes(status))query=query.eq("status",status);
      const {data,error}=await query;
      if(error)return Response.json({error:"Impossible de charger les dossiers de sécurité."},{status:500});
      return Response.json({cases:data||[],permissions:{canMakeFinalDecision:actor.isAdmin}});
    },
    POST:async({request})=>{
      const actor=await authorize(request);
      if(!actor)return Response.json({error:"Accès réservé à l’équipe autorisée ElooGo."},{status:403});
      const parsed=decisionSchema.safeParse(await request.json().catch(()=>null));
      if(!parsed.success)return Response.json({error:"Action de sécurité invalide."},{status:400});
      const {caseId,status,note}=parsed.data;
      if(!actor.isAdmin&&!["under_review","awaiting_information"].includes(status))
        return Response.json({error:"Les agents peuvent examiner les dossiers et demander des informations. Les décisions finales restent réservées au Super Admin."},{status:403});
      const {data:caseRow,error:lookupError}=await db.from("tenant_email_security_cases")
        .select("id,tenant_id,status,owner_email").eq("id",caseId).maybeSingle();
      if(lookupError||!caseRow)return Response.json({error:"Dossier introuvable."},{status:404});
      const now=new Date().toISOString();
      const decision=actor.isAdmin&&["reinstated","restricted","closed"].includes(status)?status:null;
      const {error:updateError}=await db.from("tenant_email_security_cases").update({
        status,decision,decision_note:note||null,reviewed_by:actor.user.id,reviewed_at:now,updated_at:now
      }).eq("id",caseId);
      if(updateError)return Response.json({error:"Impossible d’enregistrer l’action."},{status:500});
      if(actor.isAdmin){
        const controlStatus=status==="reinstated"?"active":status==="under_review"||status==="awaiting_information"?"restricted":"suspended";
        const {error:controlError}=await db.from("tenant_email_security_controls").upsert({
          tenant_id:caseRow.tenant_id,status:controlStatus,reason:note||("Dossier de sécurité : "+status),
          updated_at:now,updated_by:actor.user.id,review_due_at:status==="awaiting_information"?new Date(Date.now()+7*86400000).toISOString():null
        },{onConflict:"tenant_id"});
        if(controlError)return Response.json({error:"Action enregistrée, mais la restriction des envois doit être vérifiée."},{status:500});
      }
      if(caseRow.owner_email){
        const {data:tenant}=await db.from("tenants").select("name,created_by").eq("id",caseRow.tenant_id).maybeSingle();
        if(tenant?.created_by)await db.from("notifications").insert({
          tenant_id:caseRow.tenant_id,user_id:tenant.created_by,recipient_email:caseRow.owner_email,recipient_name:tenant.name,
          event_key:"tenant_email_security_"+status,title:status==="reinstated"?"Envois e-mail rétablis":status==="awaiting_information"?"Informations requises concernant vos e-mails":"Mise à jour de votre examen de sécurité",
          body:note||(status==="awaiting_information"?"L’équipe ElooGo demande des informations complémentaires avant de statuer sur votre capacité d’envoi.":status==="reinstated"?"Après examen, ElooGo a rétabli vos envois e-mail.":"Votre dossier de sécurité est pris en charge par l’équipe ElooGo."),
          action_url:"/app/dashboard",entity_type:"tenant_email_security_case",entity_id:caseId
        });
      }
      await db.from("platform_audit_logs").insert({
        actor_id:actor.user.id,action:"platform.tenant_email_security_"+status,
        details:{case_id:caseId,tenant_id:caseRow.tenant_id,note:note.slice(0,500),actor_type:actor.isAdmin?"admin":"support_agent"}
      });
      return Response.json({ok:true,status,mailSendingStatus:actor.isAdmin?(status==="reinstated"?"active":status==="under_review"||status==="awaiting_information"?"restricted":"suspended"):undefined});
    }
  }}
});

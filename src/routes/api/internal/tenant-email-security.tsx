import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";

const decisionSchema=z.object({
  caseId:z.string().uuid(),
  status:z.enum(["under_review","awaiting_information","reinstated","restricted","closed"]),
  note:z.string().trim().max(2000).default(""),
});

async function authorizeAdmin(request:Request){
  const token=(request.headers.get("authorization")||"").replace(/^Bearer\\s+/i,"").trim();
  if(!token||token.length>4096)return null;
  const {data,error}=await db.auth.getUser(token);
  if(error||!data.user)return null;
  const {data:roles}=await db.from("user_roles").select("role").eq("user_id",data.user.id);
  return (roles||[]).some((row:any)=>row.role==="admin")?data.user:null;
}

export const Route=createFileRoute("/api/internal/tenant-email-security")({
  server:{handlers:{
    GET:async({request})=>{
      const admin=await authorizeAdmin(request);
      if(!admin)return Response.json({error:"Accès réservé aux superadministrateurs."},{status:403});
      const url=new URL(request.url);
      const status=url.searchParams.get("status");
      let query=db.from("tenant_email_security_cases")
        .select("id,tenant_id,owner_email,severity,status,detection_rule,reasons,sender_identity,recipient,subject,body_excerpt,evidence,decision,decision_note,created_at,updated_at,reviewed_at,tenants(name,slug,status)")
        .order("created_at",{ascending:false}).limit(200);
      if(status&&["open","under_review","awaiting_information","reinstated","restricted","closed"].includes(status))query=query.eq("status",status);
      const {data,error}=await query;
      if(error)return Response.json({error:"Impossible de charger les dossiers de sécurité."},{status:500});
      return Response.json({cases:data||[]});
    },
    POST:async({request})=>{
      const admin=await authorizeAdmin(request);
      if(!admin)return Response.json({error:"Accès réservé aux superadministrateurs."},{status:403});
      const parsed=decisionSchema.safeParse(await request.json().catch(()=>null));
      if(!parsed.success)return Response.json({error:"Décision de sécurité invalide."},{status:400});
      const {caseId,status,note}=parsed.data;
      const {data:caseRow,error:lookupError}=await db.from("tenant_email_security_cases")
        .select("id,tenant_id,status,owner_email").eq("id",caseId).maybeSingle();
      if(lookupError||!caseRow)return Response.json({error:"Dossier introuvable."},{status:404});
      const now=new Date().toISOString();
      const decision=["reinstated","restricted","closed"].includes(status)?status:null;
      const {error:updateError}=await db.from("tenant_email_security_cases").update({
        status,decision,decision_note:note||null,reviewed_by:admin.id,reviewed_at:now,updated_at:now
      }).eq("id",caseId);
      if(updateError)return Response.json({error:"Impossible d’enregistrer la décision."},{status:500});
      const controlStatus=status==="reinstated"?"active":status==="under_review"||status==="awaiting_information"?"restricted":"suspended";
      const {error:controlError}=await db.from("tenant_email_security_controls").upsert({
        tenant_id:caseRow.tenant_id,status:controlStatus,reason:note||("Dossier de sécurité : "+status),
        updated_at:now,updated_by:admin.id,review_due_at:status==="awaiting_information"?new Date(Date.now()+7*86400000).toISOString():null
      },{onConflict:"tenant_id"});
      if(controlError)return Response.json({error:"Décision enregistrée, mais la restriction des envois doit être vérifiée."},{status:500});
      if(caseRow.owner_email){
        const {data:tenant}=await db.from("tenants").select("name,created_by").eq("id",caseRow.tenant_id).maybeSingle();
        if(tenant?.created_by)await db.from("notifications").insert({
          tenant_id:caseRow.tenant_id,user_id:tenant.created_by,recipient_email:caseRow.owner_email,recipient_name:tenant.name,
          event_key:"tenant_email_security_"+status,title:status==="reinstated"?"Envois e-mail rétablis":status==="awaiting_information"?"Informations requises concernant vos e-mails":"Mise à jour de votre examen de sécurité",
          body:note|| (status==="awaiting_information"?"L’équipe ElooGo demande des informations complémentaires avant de statuer sur votre capacité d’envoi.":status==="reinstated"?"Après examen, ElooGo a rétabli vos envois e-mail.":"La restriction de vos envois e-mail est maintenue."),
          action_url:"/app/live-chat",entity_type:"tenant_email_security_case",entity_id:caseId
        });
      }
      await db.from("platform_audit_logs").insert({
        actor_id:admin.id,action:"platform.tenant_email_security_"+status,
        details:{case_id:caseId,tenant_id:caseRow.tenant_id,note:note.slice(0,500)}
      });
      return Response.json({ok:true,status,mailSendingStatus:controlStatus});
    }
  }}
});

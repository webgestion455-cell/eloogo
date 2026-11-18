import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin as db } from "@/integrations/supabase/client.server";
import { authorizeTenantPermission } from "@/lib/server/authorization";

const domainSchema=z.string().trim().toLowerCase().max(253).regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i);
const requestSchema=z.object({
  tenantId:z.string().uuid(),
  requestId:z.string().uuid().optional(),
  brandName:z.string().trim().min(2).max(120),
  relationshipType:z.enum(["agency","reseller","franchise","employee","partner","other"]),
  authorizedDomains:z.array(domainSchema).max(20).default([]),
  proofUrl:z.string().url().max(2000).refine((value)=>value.startsWith("https://"),"Une URL HTTPS est requise.").optional().or(z.literal("")),
  details:z.string().trim().min(20).max(3000),
});
async function authorize(request:Request,tenantId:string){
  const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
  if(!token||token.length>4096)return null;
  const {data,error}=await db.auth.getUser(token);
  if(error||!data.user)return null;
  const {data:tenant}=await db.from("tenants").select("id,name,slug,created_by,status").eq("id",tenantId).maybeSingle();
  if(!tenant||tenant.status!=="active")return null;
  const allowed=await authorizeTenantPermission(db,token,data.user.id,tenantId,"messages.manage");
  return allowed?{user:data.user,tenant}:null;
}
export const Route=createFileRoute("/api/internal/tenant-brand-authorization")({
 server:{handlers:{
  GET:async({request})=>{
   const tenantId=new URL(request.url).searchParams.get("tenantId")||"";
   if(!z.string().uuid().safeParse(tenantId).success)return Response.json({error:"Espace invalide."},{status:400});
   const actor=await authorize(request,tenantId);
   if(!actor)return Response.json({error:"Accès refusé à cet espace."},{status:403});
   const {data,error}=await db.from("platform_brand_authorization_requests")
    .select("id,brand_name,relationship_type,authorized_domains,proof_url,details,status,decision_note,reviewed_at,created_at,updated_at")
    .eq("tenant_id",tenantId).order("created_at",{ascending:false}).limit(50);
   if(error)return Response.json({error:"Impossible de charger les demandes d’autorisation."},{status:500});
   return Response.json({requests:data||[]});
  },
  POST:async({request})=>{
   const raw=await request.json().catch(()=>null);
   const parsed=requestSchema.safeParse(raw);
   if(!parsed.success)return Response.json({error:"Vérifiez le nom de la marque, les domaines et les justificatifs."},{status:400});
   const p=parsed.data;
   const actor=await authorize(request,p.tenantId);
   if(!actor)return Response.json({error:"Accès refusé à cet espace."},{status:403});
   if(p.requestId){
    const {data:existing,error:lookupError}=await db.from("platform_brand_authorization_requests").select("id,status,brand_name").eq("id",p.requestId).eq("tenant_id",p.tenantId).maybeSingle();
    if(lookupError||!existing)return Response.json({error:"Demande introuvable."},{status:404});
    if(existing.status!=="awaiting_information")return Response.json({error:"Cette demande n’attend pas de complément."},{status:409});
    if(existing.brand_name.toLowerCase()!==p.brandName.toLowerCase())return Response.json({error:"Le nom de la marque de ce dossier ne peut pas être modifié."},{status:400});
    const {data:updated,error:updateError}=await db.from("platform_brand_authorization_requests").update({
      relationship_type:p.relationshipType,authorized_domains:p.authorizedDomains,proof_url:p.proofUrl||null,
      details:p.details,status:"pending",updated_at:new Date().toISOString()
    }).eq("id",p.requestId).select("id,brand_name,status,created_at").single();
    if(updateError||!updated)return Response.json({error:"Impossible d’enregistrer vos compléments."},{status:500});
    const [{data:admins},{data:staff}]=await Promise.all([
      db.from("user_roles").select("user_id").eq("role","admin"),
      db.from("platform_staff").select("user_id,department,departments,permissions").eq("active",true)
    ]);
    const recipients=new Set<string>((admins||[]).map((row:any)=>row.user_id).filter(Boolean));
    for(const row of staff||[])if(row.department==="support"||row.department==="product"||row.departments?.includes("support")||row.departments?.includes("product")||row.permissions?.includes("support.manage"))if(row.user_id)recipients.add(row.user_id);
    if(recipients.size)await db.from("platform_notifications").insert([...recipients].map(user_id=>({
      user_id,event_key:"platform.brand_authorization_response_received",title:"Compléments reçus pour une autorisation de marque",
      body:actor.tenant.name+" a transmis les informations demandées pour "+existing.brand_name+".",
      action_url:"/support"
    })));
    await db.from("platform_audit_logs").insert({actor_id:actor.user.id,action:"platform.brand_authorization_response_received",details:{request_id:p.requestId,tenant_id:p.tenantId,brand_name:existing.brand_name}});
    return Response.json({ok:true,request:updated,updated:true});
   }
   const {data:existing}=await db.from("platform_brand_authorization_requests").select("id,status")
    .eq("tenant_id",p.tenantId).ilike("brand_name",p.brandName).in("status",["pending","under_review","awaiting_information","approved"]).limit(1).maybeSingle();
   if(existing)return Response.json({error:existing.status==="approved"?"Cette marque est déjà autorisée pour votre espace.":"Une demande existe déjà pour cette marque."},{status:409});
   const {data:created,error}=await db.from("platform_brand_authorization_requests").insert({
    tenant_id:p.tenantId,submitted_by:actor.user.id,brand_name:p.brandName,relationship_type:p.relationshipType,
    authorized_domains:p.authorizedDomains,proof_url:p.proofUrl||null,details:p.details,status:"pending"
   }).select("id,brand_name,status,created_at").single();
   if(error||!created)return Response.json({error:"Impossible d’enregistrer la demande."},{status:500});
   const [{data:admins},{data:staff}]=await Promise.all([
    db.from("user_roles").select("user_id").eq("role","admin"),
    db.from("platform_staff").select("user_id,department,departments,permissions").eq("active",true)
   ]);
   const recipients=new Set<string>((admins||[]).map((row:any)=>row.user_id).filter(Boolean));
   for(const row of staff||[])if(row.department==="support"||row.department==="product"||row.departments?.includes("support")||row.departments?.includes("product")||row.permissions?.includes("support.manage"))if(row.user_id)recipients.add(row.user_id);
   if(recipients.size)await db.from("platform_notifications").insert([...recipients].map(user_id=>({
    user_id,event_key:"platform.brand_authorization_requested",title:"Demande d’autorisation de marque",
    body:actor.tenant.name+" demande l’autorisation d’utiliser "+p.brandName+".",
    action_url:"/support"
   })));
   return Response.json({ok:true,request:created});
  }
 }}
});

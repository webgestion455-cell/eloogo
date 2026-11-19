import { useQuery,useQueryClient } from "@tanstack/react-query";
import { useEffect,useMemo,useState } from "react";
import { AlertTriangle, BadgeCheck, CheckCircle2, Clock3, FileCheck2, Loader2, Search, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

type Mode="admin"|"support"|"security";
type SecurityTab="tenant"|"controls"|"platform"|"brands";
const SECURITY_TABS:SecurityTab[]=["tenant","controls","platform","brands"];
function readSecurityTab():SecurityTab{if(typeof window==="undefined")return "tenant";const value=new URLSearchParams(window.location.search).get("securityTab");return SECURITY_TABS.includes(value as SecurityTab)?value as SecurityTab:"tenant";}
type TenantCase={id:string;tenant_id:string;assigned_to?:string|null;assigned_department?:string|null;severity:string;status:string;detection_rule:string;reasons:string[];sender_identity:string|null;recipient:string|null;subject:string|null;body_excerpt:string|null;evidence:Record<string,any>;response?:{answers:Record<string,string>;supporting_url:string|null;submitted_at:string}|null;decision_note:string|null;created_at:string;tenants?:{name?:string;slug?:string}|null};
type PlatformEvent={id:string;assigned_to?:string|null;assigned_department?:string|null;source:string;severity:string;status:string;detection_rule:string;sender_identity:string|null;recipient:string|null;subject:string|null;body_excerpt:string|null;reasons:string[];evidence:Record<string,any>;decision_note:string|null;created_at:string};
type BrandRequest={id:string;tenant_id:string;brand_name:string;relationship_type:string;authorized_domains:string[];proof_url:string|null;details:string;status:string;decision_note:string|null;created_at:string;tenants?:{name?:string;slug?:string}|null};
type SecurityAgent={user_id:string;display_name:string|null;email_title:string|null;departments:string[]};
type SecurityControl={tenant_id:string;status:string;reason:string|null;updated_at:string;review_due_at:string|null;tenants?:{name?:string;slug?:string}|null};
const statusLabels:Record<string,string>={open:"À examiner",pending:"À vérifier",under_review:"En cours d’examen",awaiting_information:"Informations demandées",reinstated:"Rétabli",restricted:"E-mails suspendus",closed:"Clôturé",confirmed:"Phishing confirmé",dismissed:"Alerte écartée",approved:"Autorisation accordée",rejected:"Demande refusée",revoked:"Autorisation retirée"};
const relationshipLabels:Record<string,string>={agency:"Agence",reseller:"Revendeur",franchise:"Franchise",employee:"Représentant",partner:"Partenaire",other:"Autre"};
export function TenantEmailSecurityWorkspace({mode}:{mode:Mode}){
 const qc=useQueryClient();
 const [tab,setTab]=useState<SecurityTab>(readSecurityTab);
 const selectTab=(next:SecurityTab)=>{setTab(next);const url=new URL(window.location.href);url.searchParams.set("securityTab",next);window.history.pushState({...window.history.state,eloogoSecurityTab:next},"",url);};
 useEffect(()=>{const restore=()=>setTab(readSecurityTab());window.addEventListener("popstate",restore);return()=>window.removeEventListener("popstate",restore);},[]);
 const [search,setSearch]=useState("");
 const [notes,setNotes]=useState<Record<string,string>>({});
 const [assignments,setAssignments]=useState<Record<string,string>>({});
 const admin=mode==="admin";
 const canResolve=admin||mode==="support";
 const queue=useQuery({queryKey:["eloogo-email-security-workspace"],queryFn:async()=>{
  const {data}=await supabase.auth.getSession();const token=data.session?.access_token;
  if(!token)throw new Error("Session expirée.");
  const response=await fetch("/api/internal/tenant-email-security",{headers:{Authorization:"Bearer "+token}});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||"Impossible de charger les dossiers.");
  return result as {cases:TenantCase[];platformEvents:PlatformEvent[];brandRequests:BrandRequest[];controls:SecurityControl[];agents:SecurityAgent[]};
 },refetchInterval:15000});
 const cases=queue.data?.cases||[],events=queue.data?.platformEvents||[],brands=queue.data?.brandRequests||[],controls=queue.data?.controls||[];
 const filtered=useMemo(()=>{
  const q=search.trim().toLowerCase();
  if(tab==="tenant")return cases.filter(x=>!q||[x.tenants?.name,x.tenants?.slug,x.sender_identity,x.recipient,x.subject,x.detection_rule].some(v=>(v||"").toLowerCase().includes(q)));
  if(tab==="controls")return controls.filter(x=>!q||[x.tenants?.name,x.tenants?.slug,x.reason,x.status].some(v=>(v||"").toLowerCase().includes(q)));
  if(tab==="platform")return events.filter(x=>!q||[x.source,x.sender_identity,x.recipient,x.subject,x.detection_rule].some(v=>(v||"").toLowerCase().includes(q)));
  return brands.filter(x=>!q||[x.brand_name,x.tenants?.name,x.tenants?.slug,x.relationship_type].some(v=>(v||"").toLowerCase().includes(q)));
 },[tab,cases,events,brands,controls,search]);
 async function act(caseType:"tenant_case"|"tenant_control"|"platform_event"|"brand_request",caseId:string,status:string){
  const {data}=await supabase.auth.getSession();const token=data.session?.access_token;
  if(!token){toast.error("Session expirée.");return;}
  try{
   const response=await fetch("/api/internal/tenant-email-security",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({caseType,caseId,status,note:notes[caseId]||""})});
   const result=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(result.error||"L’action n’a pas pu être enregistrée.");
   toast.success("Action enregistrée et journalisée.");
   setNotes(old=>({...old,[caseId]:""}));
   await qc.invalidateQueries({queryKey:["eloogo-email-security-workspace"]});
  }catch(error){toast.error(error instanceof Error?error.message:"Erreur inattendue.");}
 }
 const agents=queue.data?.agents||[];
 async function assign(caseType:"tenant_case"|"platform_event",caseId:string,assignedDepartment:"security"|"compliance"){
  const {data}=await supabase.auth.getSession();const token=data.session?.access_token;
  if(!token){toast.error("Session expirée.");return;}
  try{
   const response=await fetch("/api/internal/tenant-email-security",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({action:"assign",caseType,caseId,assigneeId:assignments[caseId]||null,department:assignedDepartment,note:notes[caseId]||""})});
   const result=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(result.error||"L’affectation n’a pas pu être enregistrée.");
   toast.success("Dossier affecté et historique mis à jour.");
   await qc.invalidateQueries({queryKey:["eloogo-email-security-workspace"]});
  }catch(error){toast.error(error instanceof Error?error.message:"Erreur inattendue.");}
 }
 function assignmentControl(caseType:"tenant_case"|"platform_event",item:{id:string;assigned_to?:string|null;assigned_department?:string|null}){
  if(!admin)return null;
  return <div className="grid gap-2 rounded-xl border border-primary/20 bg-primary/[0.03] p-3 sm:grid-cols-[minmax(0,1fr)_180px_auto]">
   <label className="min-w-0 text-xs font-medium text-muted-foreground">Agent responsable
    <select className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" value={assignments[item.id]??item.assigned_to??""} onChange={e=>setAssignments(old=>({...old,[item.id]:e.target.value}))}>
     <option value="">Non affecté</option>{agents.map(agent=><option key={agent.user_id} value={agent.user_id}>{agent.display_name||"Agent ElooGo"}{agent.email_title?" — "+agent.email_title:""}</option>)}
    </select>
   </label>
   <label className="text-xs font-medium text-muted-foreground">Département
    <select className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm text-foreground" defaultValue={item.assigned_department||"security"} id={"security-dept-"+item.id}>
     <option value="security">Cybersécurité</option><option value="compliance">Conformité</option>
    </select>
   </label>
   <div className="flex items-end"><Button size="sm" className="w-full" onClick={()=>{const el=document.getElementById("security-dept-"+item.id) as HTMLSelectElement|null;void assign(caseType,item.id,(el?.value==="compliance"?"compliance":"security"));}}>Enregistrer</Button></div>
  </div>;
 }
 const openCount=cases.filter(x=>["open","under_review","awaiting_information"].includes(x.status)).length+events.filter(x=>["open","under_review","awaiting_information"].includes(x.status)).length;
 const pendingBrands=brands.filter(x=>["pending","under_review","awaiting_information"].includes(x.status)).length;
 const tabs=[{id:"tenant" as const,label:"Dossiers entreprises",count:cases.length,icon:ShieldAlert},{id:"controls" as const,label:"Restrictions actives",count:controls.filter(x=>x.status==="suspended"||x.status==="restricted").length,icon:ShieldCheck},{id:"platform" as const,label:"Signalements publics",count:events.length,icon:AlertTriangle},{id:"brands" as const,label:"Autorisations de marques",count:brands.length,icon:BadgeCheck}];
 return <div className="min-w-0 space-y-4">
  <section className="rounded-2xl border bg-card p-4 sm:p-5">
   <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><ShieldCheck className="h-5 w-5"/></span><div><h2 className="font-semibold">Centre de confiance et de lutte contre le phishing</h2><p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">Analysez les signaux, examinez les preuves, demandez des justificatifs et consignez chaque décision. La simple mention d’une marque ne constitue pas une infraction : les usages professionnels autorisés peuvent être vérifiés et approuvés.</p></div></div><Button type="button" variant="outline" size="sm" onClick={()=>void queue.refetch()} disabled={queue.isFetching}><Loader2 className={"mr-2 h-4 w-4 "+(queue.isFetching?"animate-spin":"")}/>Actualiser</Button></div>
   <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4"><div className="rounded-xl bg-muted/50 p-3"><p className="text-xs text-muted-foreground">Dossiers entreprises</p><p className="mt-1 text-2xl font-semibold tabular-nums">{cases.length}</p></div><div className="rounded-xl bg-muted/50 p-3"><p className="text-xs text-muted-foreground">Alertes publiques</p><p className="mt-1 text-2xl font-semibold tabular-nums">{events.length}</p></div><div className="rounded-xl bg-muted/50 p-3"><p className="text-xs text-muted-foreground">À examiner</p><p className="mt-1 text-2xl font-semibold tabular-nums">{openCount}</p></div><div className="rounded-xl bg-muted/50 p-3"><p className="text-xs text-muted-foreground">Demandes de marque en attente</p><p className="mt-1 text-2xl font-semibold tabular-nums">{pendingBrands}</p></div></div>
  </section>
  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{tabs.map(item=><button key={item.id} type="button" onClick={()=>selectTab(item.id)} className={"flex min-w-0 items-center gap-3 rounded-xl border p-3 text-left transition "+(tab===item.id?"border-primary bg-primary/[0.06]":"bg-card hover:bg-muted/40")}><item.icon className={"h-5 w-5 shrink-0 "+(tab===item.id?"text-primary":"text-muted-foreground")}/><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{item.label}</span><span className="text-xs text-muted-foreground">{item.count} dossier(s)</span></span></button>)}</div>
  <div className="flex flex-col gap-2 sm:flex-row"><div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/><Input className="pl-9" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Rechercher une entreprise, une marque, un expéditeur…"/></div><span className="self-center text-xs text-muted-foreground">{filtered.length} résultat(s)</span></div>
  {queue.isLoading?<div className="flex justify-center rounded-xl border bg-card p-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground"/></div>:queue.isError?<div className="rounded-xl border border-destructive/30 bg-card p-5"><p className="font-medium text-destructive">La file de sécurité n’a pas pu être chargée.</p><p className="mt-1 text-sm text-muted-foreground">{queue.error.message}</p><Button className="mt-3" size="sm" variant="outline" onClick={()=>void queue.refetch()}>Réessayer</Button></div>:filtered.length===0?<div className="rounded-xl border bg-card p-10 text-center"><ShieldCheck className="mx-auto h-8 w-8 text-muted-foreground"/><p className="mt-3 font-medium">Aucun dossier dans cette file</p><p className="mt-1 text-sm text-muted-foreground">Les nouveaux signalements et demandes apparaîtront ici.</p></div>:
   <div className="space-y-3">{tab==="controls"?(filtered as SecurityControl[]).map(item=><article key={item.tenant_id} className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><h3 className="font-semibold">{item.tenants?.name||"Espace entreprise"}</h3><p className="mt-1 break-all text-xs text-muted-foreground">{item.tenants?.slug||item.tenant_id} · Modifié le {new Date(item.updated_at).toLocaleString("fr-FR")}</p></div><span className="w-fit rounded-full border px-2.5 py-1 text-xs font-medium">{item.status==="suspended"?"Envois suspendus":item.status==="restricted"?"Restriction active":"Actif"}</span></div>
    <p className="rounded-xl bg-muted/40 p-3 text-sm whitespace-pre-wrap">{item.reason||"Aucun motif enregistré."}</p>
    {item.status==="suspended"||item.status==="restricted"?<><Textarea rows={2} value={notes[item.tenant_id]||""} onChange={e=>setNotes(old=>({...old,[item.tenant_id]:e.target.value}))} placeholder="Motif de rétablissement obligatoire…"/><div className="flex flex-wrap gap-2">{canResolve&&<Button size="sm" onClick={()=>void act("tenant_control",item.tenant_id,"reinstated")} disabled={!notes[item.tenant_id]?.trim()}><CheckCircle2 className="mr-1.5 h-4 w-4"/>Rétablir les envois</Button>}{canResolve&&<Button size="sm" variant="destructive" onClick={()=>void act("tenant_control",item.tenant_id,"restricted")}>Maintenir la restriction</Button>}</div></>:<span className="text-xs text-muted-foreground">Aucune restriction active.</span>}
   </article>):tab==="tenant"?(filtered as TenantCase[]).map(item=><article key={item.id} className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{item.tenants?.name||"Espace entreprise"}</h3><span className="rounded-full border px-2 py-0.5 text-[11px]">{item.severity==="critical"?"Critique":item.severity==="high"?"Élevé":"Modéré"}</span></div><p className="mt-1 break-all text-xs text-muted-foreground">{item.tenants?.slug||item.tenant_id} · {item.detection_rule} · {new Date(item.created_at).toLocaleString("fr-FR")}</p></div><span className="w-fit rounded-full border px-2.5 py-1 text-xs font-medium">{statusLabels[item.status]||item.status}</span></div>
    <div className="grid gap-2 rounded-xl bg-muted/40 p-3 text-sm sm:grid-cols-2"><p className="break-words"><span className="text-muted-foreground">Expéditeur : </span>{item.sender_identity||"—"}</p><p className="break-words"><span className="text-muted-foreground">Destinataire : </span>{item.recipient||"—"}</p><p className="break-words sm:col-span-2"><span className="text-muted-foreground">Objet : </span>{item.subject||"—"}</p></div>
    <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Signaux détectés</p><ul className="list-disc space-y-1 pl-5 text-sm">{(item.reasons||[]).map((reason,i)=><li key={i}>{reason}</li>)}</ul>{typeof item.evidence?.brand==="string"&&<p className="mt-2 text-xs text-muted-foreground">Marque détectée : {item.evidence.brand}</p>}</div>
    {item.body_excerpt&&<details className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-medium">Examiner le contenu du message</summary><pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs">{item.body_excerpt}</pre></details>}
    {item.decision_note&&<p className="rounded-lg bg-muted/40 p-3 text-sm"><strong>Dernière note :</strong> {item.decision_note}</p>}{item.response&&<details className="rounded-xl border border-primary/20 p-3"><summary className="cursor-pointer text-sm font-semibold">Réponse de l’entreprise reçue · {new Date(item.response.submitted_at).toLocaleString("fr-FR")}</summary><div className="mt-3 space-y-3">{Object.entries(item.response.answers||{}).map(([key,value])=><div key={key}><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{key.replace(/_/g," ")}</p><p className="mt-1 whitespace-pre-wrap text-sm">{value}</p></div>)}{item.response.supporting_url&&<a href={item.response.supporting_url} target="_blank" rel="noreferrer" className="break-all text-sm text-primary underline">Ouvrir le justificatif fourni</a>}</div></details>}{assignmentControl("tenant_case",item)}
    {!["closed","reinstated"].includes(item.status)&&<><Textarea rows={2} value={notes[item.id]||""} onChange={e=>setNotes(old=>({...old,[item.id]:e.target.value}))} placeholder="Note d’examen, éléments à demander ou motif de décision…"/><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={()=>void act("tenant_case",item.id,"under_review")}><Clock3 className="mr-1.5 h-4 w-4"/>Prendre en charge</Button><Button size="sm" variant="outline" onClick={()=>void act("tenant_case",item.id,"awaiting_information")}>Demander des justificatifs</Button>{canResolve&&<><Button size="sm" onClick={()=>void act("tenant_case",item.id,"reinstated")}><CheckCircle2 className="mr-1.5 h-4 w-4"/>Rétablir</Button><Button size="sm" variant="outline" onClick={()=>void act("tenant_case",item.id,"restricted")}><AlertTriangle className="mr-1.5 h-4 w-4"/>Suspendre les e-mails</Button><Button size="sm" variant="destructive" onClick={()=>void act("tenant_case",item.id,"closed")}><XCircle className="mr-1.5 h-4 w-4"/>Clôturer</Button></>}</div></>}
   </article>):tab==="platform"?(filtered as PlatformEvent[]).map(item=><article key={item.id} className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between"><div><h3 className="font-semibold">{item.subject||"Signalement public"}</h3><p className="mt-1 text-xs text-muted-foreground">{item.source} · {item.detection_rule} · {new Date(item.created_at).toLocaleString("fr-FR")}</p></div><span className="w-fit rounded-full border px-2.5 py-1 text-xs">{statusLabels[item.status]||item.status}</span></div>
    <div className="grid gap-2 rounded-xl bg-muted/40 p-3 text-sm sm:grid-cols-2"><p className="break-words"><span className="text-muted-foreground">Expéditeur : </span>{item.sender_identity||"—"}</p><p className="break-words"><span className="text-muted-foreground">Destinataire : </span>{item.recipient||"—"}</p></div>
    <ul className="list-disc space-y-1 pl-5 text-sm">{(item.reasons||[]).map((reason,i)=><li key={i}>{reason}</li>)}</ul>
    {item.body_excerpt&&<details className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-medium">Examiner le contenu signalé</summary><pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs">{item.body_excerpt}</pre></details>}
    {item.decision_note&&<p className="rounded-lg bg-muted/40 p-3 text-sm">{item.decision_note}</p>}{assignmentControl("platform_event",item)}
    {!["closed","dismissed","confirmed"].includes(item.status)&&<><Textarea rows={2} value={notes[item.id]||""} onChange={e=>setNotes(old=>({...old,[item.id]:e.target.value}))} placeholder="Note d’examen et justification…"/><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={()=>void act("platform_event",item.id,"under_review")}>Prendre en charge</Button><Button size="sm" variant="outline" onClick={()=>void act("platform_event",item.id,"awaiting_information")}>Demander des informations</Button>{canResolve&&<><Button size="sm" onClick={()=>void act("platform_event",item.id,"confirmed")}>Confirmer le phishing</Button><Button size="sm" variant="outline" onClick={()=>void act("platform_event",item.id,"dismissed")}>Écarter l’alerte</Button><Button size="sm" variant="destructive" onClick={()=>void act("platform_event",item.id,"closed")}>Clôturer</Button></>}</div></>}
   </article>):(filtered as BrandRequest[]).map(item=><article key={item.id} className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><h3 className="flex items-center gap-2 font-semibold"><BadgeCheck className="h-4 w-4 text-primary"/>{item.brand_name}</h3><p className="mt-1 text-xs text-muted-foreground">{item.tenants?.name||"Espace entreprise"} · {relationshipLabels[item.relationship_type]||item.relationship_type} · {new Date(item.created_at).toLocaleString("fr-FR")}</p></div><span className="w-fit rounded-full border px-2.5 py-1 text-xs">{statusLabels[item.status]||item.status}</span></div>
    <div className="rounded-xl bg-muted/40 p-3 text-sm"><p className="whitespace-pre-wrap">{item.details}</p><p className="mt-2 text-xs text-muted-foreground">Domaines déclarés : {(item.authorized_domains||[]).join(", ")||"Aucun"}</p>{item.proof_url&&<a href={item.proof_url} target="_blank" rel="noreferrer" className="mt-2 inline-block break-all text-primary underline">Consulter le justificatif fourni</a>}</div>
    {item.decision_note&&<p className="rounded-lg bg-muted/40 p-3 text-sm"><strong>Dernière décision :</strong> {item.decision_note}</p>}
    {!["rejected","revoked","approved"].includes(item.status)&&<><Textarea rows={2} value={notes[item.id]||""} onChange={e=>setNotes(old=>({...old,[item.id]:e.target.value}))} placeholder="Demander une pièce complémentaire ou motiver la décision…"/><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={()=>void act("brand_request",item.id,"under_review")}>Prendre en charge</Button><Button size="sm" variant="outline" onClick={()=>void act("brand_request",item.id,"awaiting_information")}>Demander un complément</Button>{admin&&<><Button size="sm" onClick={()=>void act("brand_request",item.id,"approved")}><CheckCircle2 className="mr-1.5 h-4 w-4"/>Approuver l’usage</Button><Button size="sm" variant="destructive" onClick={()=>void act("brand_request",item.id,"rejected")}>Refuser</Button></>}</div></>}
    {admin&&item.status==="approved"&&<><Textarea rows={2} value={notes[item.id]||""} onChange={e=>setNotes(old=>({...old,[item.id]:e.target.value}))} placeholder="Motif du retrait de l’autorisation…"/><Button size="sm" variant="destructive" onClick={()=>void act("brand_request",item.id,"revoked")}>Retirer l’autorisation</Button></>}
   </article>)}</div>}
  <p className="text-xs leading-5 text-muted-foreground">{admin?"Le Super Admin supervise les dossiers, affecte les agents et prend les décisions finales.":"Les agents habilités peuvent examiner les dossiers et demander des informations. Les décisions finales restent soumises aux permissions du Super Admin et du Support."} Toutes les actions sont journalisées.</p>
 </div>;
}

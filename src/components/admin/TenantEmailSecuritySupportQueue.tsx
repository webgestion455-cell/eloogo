import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AlertTriangle, Clock3, Loader2, ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

type SecurityCase={id:string;tenant_id:string;severity:string;status:string;detection_rule:string;reasons:string[];sender_identity:string|null;recipient:string|null;subject:string|null;body_excerpt:string|null;evidence:Record<string,unknown>;decision_note:string|null;created_at:string;tenants?:{name?:string;slug?:string}|null};

export function TenantEmailSecuritySupportQueue(){
 const qc=useQueryClient();
 const [notes,setNotes]=useState<Record<string,string>>({});
 const cases=useQuery({queryKey:["tenant-email-security-cases"],queryFn:async()=>{
  const {data}=await supabase.auth.getSession();const token=data.session?.access_token;
  if(!token)throw new Error("Session expirée.");
  const response=await fetch("/api/internal/tenant-email-security",{headers:{Authorization:"Bearer "+token}});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||"Impossible de charger les dossiers.");
  return (result.cases||[]) as SecurityCase[];
 }});
 async function act(item:SecurityCase,status:"under_review"|"awaiting_information"){
  const {data}=await supabase.auth.getSession();const token=data.session?.access_token;
  if(!token){toast.error("Session expirée.");return;}
  try{
   const response=await fetch("/api/internal/tenant-email-security",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({caseId:item.id,status,note:notes[item.id]||""})});
   const result=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(result.error||"Action impossible.");
   toast.success(status==="under_review"?"Dossier pris en charge.":"Demande d’informations transmise dans ElooGo.");
   await qc.invalidateQueries({queryKey:["tenant-email-security-cases"]});
  }catch(error){toast.error(error instanceof Error?error.message:"Erreur inattendue.");}
 }
 return <section className="space-y-4">
  <div className="flex items-start gap-3 rounded-xl border bg-card p-4"><ShieldAlert className="mt-1 h-6 w-6 shrink-0 text-amber-600"/><div><h2 className="font-semibold">Dossiers phishing & sécurité e-mail</h2><p className="mt-1 text-sm text-muted-foreground">L’équipe Support peut examiner les preuves, prendre en charge un dossier et demander des informations à l’entreprise. Les décisions de rétablissement, de restriction définitive ou de clôture restent réservées au Super Admin.</p></div></div>
  {cases.isLoading?<div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin"/></div>:cases.isError?<p className="rounded-lg border p-4 text-sm text-destructive">{cases.error.message}</p>:!cases.data?.length?<p className="rounded-lg border p-8 text-center text-sm text-muted-foreground">Aucun dossier de sécurité.</p>:
  <div className="space-y-3">{cases.data.map(item=><article key={item.id} className="space-y-3 rounded-xl border bg-card p-4">
   <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold">{item.tenants?.name||"Espace entreprise"}</h3><p className="text-xs text-muted-foreground">{item.tenants?.slug||item.tenant_id} · {new Date(item.created_at).toLocaleString("fr-FR")}</p></div><span className="rounded-full border px-2.5 py-1 text-xs">{({open:"À examiner",under_review:"En cours",awaiting_information:"Informations demandées",reinstated:"Rétabli",restricted:"Restriction maintenue",closed:"Clôturé"} as Record<string,string>)[item.status]||item.status}</span></div>
   <div className="grid gap-2 text-sm sm:grid-cols-2"><p><span className="text-muted-foreground">Expéditeur :</span> {item.sender_identity||"—"}</p><p><span className="text-muted-foreground">Destinataire :</span> {item.recipient||"—"}</p><p className="sm:col-span-2"><span className="text-muted-foreground">Objet :</span> {item.subject||"—"}</p></div>
   <div className="rounded-lg bg-muted/40 p-3"><p className="mb-1 text-xs font-semibold">Motifs de détection</p><ul className="list-disc space-y-1 pl-5 text-sm">{(item.reasons||[]).map((reason,index)=><li key={index}>{reason}</li>)}</ul>{typeof item.evidence?.brand==="string"&&<p className="mt-2 text-xs text-muted-foreground">Marque protégée détectée : {String(item.evidence.brand)}</p>}</div>
   {item.body_excerpt&&<details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Consulter le contenu examiné</summary><pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs">{item.body_excerpt}</pre></details>}
   {["open","under_review","awaiting_information"].includes(item.status)&&<><Textarea value={notes[item.id]||""} onChange={e=>setNotes(old=>({...old,[item.id]:e.target.value}))} placeholder="Note d’examen ou informations à demander à l’entreprise…" rows={2}/><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={()=>void act(item,"under_review")}><Clock3 className="mr-1 h-4 w-4"/>Prendre en charge</Button><Button size="sm" onClick={()=>void act(item,"awaiting_information")}><AlertTriangle className="mr-1 h-4 w-4"/>Demander des informations</Button></div></>}
   {item.decision_note&&<p className="text-xs text-muted-foreground">Dernière note : {item.decision_note}</p>}
  </article>)}</div>}
 </section>;
}

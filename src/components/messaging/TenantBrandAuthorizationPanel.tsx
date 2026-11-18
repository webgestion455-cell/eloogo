import { useQuery,useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { BadgeCheck, Clock3, FileCheck2, Loader2, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

type RequestRow={id:string;brand_name:string;relationship_type:string;authorized_domains:string[];proof_url:string|null;details:string;status:string;decision_note:string|null;created_at:string};
const labels:Record<string,string>={pending:"À vérifier",under_review:"En cours d’examen",awaiting_information:"Informations demandées",approved:"Autorisation accordée",rejected:"Demande refusée",revoked:"Autorisation retirée"};
export function TenantBrandAuthorizationPanel({tenantId}:{tenantId:string}){
 const qc=useQueryClient();
 const [expanded,setExpanded]=useState(false);
 const [brandName,setBrandName]=useState("");
 const [relationshipType,setRelationshipType]=useState("agency");
 const [domains,setDomains]=useState("");
 const [proofUrl,setProofUrl]=useState("");
 const [details,setDetails]=useState("");
 const [saving,setSaving]=useState(false);
 const [editingRequestId,setEditingRequestId]=useState<string|null>(null);
 const requests=useQuery({queryKey:["tenant-brand-authorizations",tenantId],queryFn:async()=>{
  const {data}=await supabase.auth.getSession();const token=data.session?.access_token;
  if(!token)throw new Error("Session expirée.");
  const response=await fetch("/api/internal/tenant-brand-authorization?tenantId="+encodeURIComponent(tenantId),{headers:{Authorization:"Bearer "+token}});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||"Impossible de charger les demandes.");
  return (result.requests||[]) as RequestRow[];
 }});
 async function submit(event:React.FormEvent){
  event.preventDefault();if(saving)return;setSaving(true);
  try{
   const {data}=await supabase.auth.getSession();const token=data.session?.access_token;
   if(!token)throw new Error("Session expirée.");
   const response=await fetch("/api/internal/tenant-brand-authorization",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({
    tenantId,requestId:editingRequestId||undefined,brandName,relationshipType,authorizedDomains:domains.split(/[\n,;]+/).map(v=>v.trim()).filter(Boolean),proofUrl,details
   })});
   const result=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(result.error||"La demande n’a pas pu être envoyée.");
   setBrandName("");setDomains("");setProofUrl("");setDetails("");setEditingRequestId(null);setExpanded(false);
   await qc.invalidateQueries({queryKey:["tenant-brand-authorizations",tenantId]});
   toast.success(result.updated?"Compléments transmis à l’équipe ElooGo.":"Demande transmise à l’équipe ElooGo.");
  }catch(error){toast.error(error instanceof Error?error.message:"Erreur inattendue.");}
  finally{setSaving(false);}
 }
 return <section className="mb-4 overflow-hidden rounded-2xl border bg-card">
  <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
   <div className="flex min-w-0 items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><ShieldCheck className="h-5 w-5"/></span><div className="min-w-0"><h2 className="font-semibold">Utilisation autorisée d’une marque</h2><p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">Mentionner une marque n’est pas interdit. Si votre agence ou votre entreprise agit pour son compte, transmettez vos justificatifs pour faire vérifier cette relation et éviter les alertes injustifiées.</p></div></div>
   <Button type="button" variant="outline" onClick={()=>{setEditingRequestId(null);setBrandName("");setDomains("");setProofUrl("");setDetails("");setExpanded(v=>!v);}} className="shrink-0">{expanded?"Fermer":"Demander une autorisation"}</Button>
  </div>
  {expanded&&<form onSubmit={submit} className="grid gap-3 border-t bg-muted/20 p-4 sm:grid-cols-2 sm:p-5">
   <label className="grid gap-1.5 text-sm font-medium">Nom de la marque<Input required minLength={2} maxLength={120} value={brandName} onChange={e=>setBrandName(e.target.value)} disabled={!!editingRequestId} placeholder="Ex. BNP Paribas"/></label>
   <label className="grid gap-1.5 text-sm font-medium">Votre relation avec la marque<select className="h-10 rounded-md border bg-background px-3 text-sm" value={relationshipType} onChange={e=>setRelationshipType(e.target.value)}><option value="agency">Agence de communication / marketing</option><option value="reseller">Revendeur ou distributeur agréé</option><option value="franchise">Franchisé</option><option value="employee">Employé ou représentant</option><option value="partner">Partenaire commercial</option><option value="other">Autre relation autorisée</option></select></label>
   <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">Domaines utilisés pour cette marque (facultatif)<Input value={domains} onChange={e=>setDomains(e.target.value)} placeholder="agence.example, campagne.example"/></label>
   <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">Lien HTTPS vers un justificatif (facultatif)<Input type="url" value={proofUrl} onChange={e=>setProofUrl(e.target.value)} placeholder="https://..."/></label>
   <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">Expliquez votre autorisation et les usages prévus<Textarea required minLength={20} maxLength={3000} rows={4} value={details} onChange={e=>setDetails(e.target.value)} placeholder="Décrivez votre mandat, le périmètre de la mission et les coordonnées de vérification…"/></label>
   <div className="flex flex-col gap-2 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs text-muted-foreground">L’équipe ElooGo examine les justificatifs. L’autorisation n’est active qu’après approbation.</p><Button type="submit" disabled={saving||!brandName.trim()||details.trim().length<20}>{saving?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:<FileCheck2 className="mr-2 h-4 w-4"/>}{editingRequestId?"Envoyer les compléments":"Envoyer la demande"}</Button></div>
  </form>}
  <div className="divide-y border-t">
   {requests.isLoading?<div className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin"/>Chargement des autorisations…</div>:requests.isError?<p className="p-4 text-sm text-destructive">{requests.error.message}</p>:requests.data?.length?requests.data.map(item=><div key={item.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><p className="font-medium">{item.brand_name}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(item.created_at).toLocaleDateString("fr-FR")} · {(item.authorized_domains||[]).join(", ")||"Aucun domaine déclaré"}</p>{item.decision_note&&<p className="mt-2 text-sm text-muted-foreground">{item.decision_note}</p>}{item.status==="awaiting_information"&&<Button type="button" size="sm" variant="outline" className="mt-2" onClick={()=>{setEditingRequestId(item.id);setBrandName(item.brand_name);setRelationshipType(item.relationship_type);setDomains((item.authorized_domains||[]).join(", "));setProofUrl(item.proof_url||"");setDetails(item.details);setExpanded(true);}}>Compléter le dossier</Button>}</div><span className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium"><Clock3 className="h-3 w-3"/>{labels[item.status]||item.status}</span></div>):<p className="p-4 text-sm text-muted-foreground">Aucune demande d’autorisation pour le moment.</p>}
  </div>
 </section>;
}

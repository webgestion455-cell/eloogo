import { useEffect,useState } from "react";
import { AlertTriangle, FileCheck2, Loader2, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/modules/tenant-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

type SecurityCase={id:string;severity:string;status:string;detection_rule:string;reasons:string[];evidence:Record<string,unknown>;subject:string|null;created_at:string};
const fieldsFor=(rule:string,reasons:string[]=[] )=>{
 if(rule==="inbound_email_phishing"&&reasons.some(reason=>/pièce jointe/i.test(reason)))return [
  {key:"file_origin",label:"Quelle est la provenance de la pièce jointe signalée ?",hint:"Précisez l’expéditeur, l’auteur, le prestataire ou le système qui a généré le fichier."},
  {key:"file_purpose",label:"Quel était l’usage professionnel prévu de ce fichier ?",hint:"Décrivez le document, le processus métier et les destinataires concernés."},
  {key:"file_validation",label:"Le fichier a-t-il été contrôlé avant son envoi ?",hint:"Indiquez les contrôles réalisés et les résultats connus."},
  {key:"file_action",label:"Quelles mesures avez-vous prises pour sécuriser les destinataires ?",hint:"Ex. retrait du fichier, rappel du message, blocage ou notification des personnes concernées."},
 ];
 if(rule==="inbound_email_phishing"&&reasons.some(reason=>/mot de passe|code OTP|PIN|donnée bancaire/i.test(reason)))return [
  {key:"origin",label:"Quel service ou collaborateur a préparé cette demande d’information sensible ?",hint:"Précisez le rôle de la personne et le processus métier concerné."},
  {key:"necessity",label:"Pourquoi le message demandait-il des identifiants, codes ou données sensibles ?",hint:"Expliquez la finalité sans communiquer aucun secret ni aucune donnée réelle."},
  {key:"brand_relationship",label:"Quelle relation votre entreprise entretient-elle avec la marque citée ?",hint:"Précisez si vous êtes partenaire, agence mandatée, revendeur ou représentant."},
  {key:"authorization",label:"Disposez-vous d’une autorisation écrite pour cette communication ?",hint:"Décrivez le périmètre et le canal autorisés."},
  {key:"mitigation",label:"Quelles mesures avez-vous prises pour protéger les destinataires ?",hint:"Précisez les actions engagées et leur date."},
 ];
 if(rule==="inbound_email_phishing")return [
  {key:"origin",label:"Quelle est l’origine exacte de cette communication et qui l’a préparée ?",hint:"Précisez le service, le collaborateur ou le prestataire à l’origine du message."},
  {key:"brand_relationship",label:"Quelle relation votre entreprise entretient-elle avec la marque ou l’organisation citée ?",hint:"Ex. agence mandatée, revendeur, franchise, partenaire ou aucune relation."},
  {key:"authorization",label:"Disposez-vous d’une autorisation pour utiliser cette marque ou cette identité ?",hint:"Expliquez le périmètre, la durée et les canaux autorisés."},
  {key:"purpose",label:"Quel était l’objectif professionnel du message envoyé ?",hint:"Décrivez le service proposé et le public visé."},
  {key:"mitigation",label:"Quelles mesures avez-vous prises depuis le signalement ?",hint:"Ex. suspension de campagne, retrait du lien, information des destinataires."},
 ];
 if(rule==="inbound_chat_phishing")return [
  {key:"origin",label:"Qui a rédigé ou envoyé le message signalé ?",hint:"Précisez le rôle de la personne et son lien avec votre entreprise."},
  {key:"context",label:"Dans quel contexte cette conversation a-t-elle eu lieu ?",hint:"Expliquez le besoin client ou le processus métier concerné."},
  {key:"links",label:"Les liens ou coordonnées transmis appartiennent-ils à votre entreprise ?",hint:"Indiquez les domaines officiels et leur finalité."},
  {key:"credentials",label:"Pourquoi le message évoquait-il des identifiants, codes ou données sensibles ?",hint:"Ne communiquez jamais de mot de passe, code OTP, PIN ou donnée bancaire."},
  {key:"mitigation",label:"Quelles mesures correctives avez-vous déjà prises ?",hint:"Précisez les actions engagées et leur date."},
 ];
 return [
  {key:"origin",label:"Quelle est la provenance du fichier ou de l’élément signalé ?",hint:"Indiquez son auteur, sa source et le contexte de réception."},
  {key:"purpose",label:"Quel était son usage professionnel prévu ?",hint:"Décrivez la tâche ou le processus auquel il était associé."},
  {key:"verification",label:"Avez-vous vérifié le fichier ou le contenu avec un outil de sécurité ?",hint:"Précisez le résultat si une analyse a été réalisée."},
  {key:"mitigation",label:"Quelles mesures de sécurisation avez-vous prises ?",hint:"Ex. retrait du fichier, isolement, blocage ou information des utilisateurs."},
 ];
};
export function TenantSecurityReviewForm(){
 const {tenant}=useTenant();
 const [items,setItems]=useState<SecurityCase[]>([]);
 const [answers,setAnswers]=useState<Record<string,Record<string,string>>>({});
 const [links,setLinks]=useState<Record<string,string>>({});
 const [loading,setLoading]=useState(true);
 const [submitting,setSubmitting]=useState<string|null>(null);
 const [error,setError]=useState("");
 const load=async()=>{
  setLoading(true);setError("");
  try{
   const {data}=await supabase.auth.getSession();const token=data.session?.access_token;
   if(!token)throw new Error("Votre session a expiré.");
   const response=await fetch("/api/internal/tenant-security-response",{headers:{Authorization:"Bearer "+token}});
   const result=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(result.error||"Impossible de charger les demandes.");
   setItems(result.cases||[]);
  }catch(e){setError(e instanceof Error?e.message:"Erreur de chargement.");}
  finally{setLoading(false);}
 };
 useEffect(()=>{void load();},[tenant.id]);
 const submit=async(item:SecurityCase)=>{
  const form=answers[item.id]||{};
  const questions=fieldsFor(item.detection_rule,item.reasons||[]);
  if(questions.some(q=>(form[q.key]||"").trim().length<10)){toast.error("Veuillez répondre à chaque question avec au moins 10 caractères.");return;}
  setSubmitting(item.id);
  try{
   const {data}=await supabase.auth.getSession();const token=data.session?.access_token;
   if(!token)throw new Error("Votre session a expiré.");
   const response=await fetch("/api/internal/tenant-security-response",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({caseId:item.id,answers:form,supportingUrl:links[item.id]||""})});
   const result=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(result.error||"Votre réponse n’a pas pu être envoyée.");
   toast.success("Votre dossier a été transmis à l’équipe ElooGo.");
   setItems(old=>old.filter(row=>row.id!==item.id));
  }catch(e){toast.error(e instanceof Error?e.message:"Erreur inattendue.");}
  finally{setSubmitting(null);}
 };
 if(loading)return <section className="rounded-2xl border bg-card p-5"><div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin"/>Vérification des demandes de sécurité…</div></section>;
 if(error)return <section className="rounded-2xl border bg-card p-5"><p className="text-sm text-destructive">{error}</p><Button className="mt-3" size="sm" variant="outline" onClick={()=>void load()}>Réessayer</Button></section>;
 if(!items.length)return null;
 return <section className="space-y-4 rounded-2xl border border-amber-500/30 bg-card p-4 sm:p-6">
  <div className="flex items-start gap-3"><span className="rounded-xl bg-amber-500/10 p-2.5 text-amber-600"><AlertTriangle className="h-5 w-5"/></span><div className="min-w-0"><h2 className="font-semibold">Dossiers de sécurité — informations requises</h2><p className="mt-1 text-sm text-muted-foreground">L’équipe ElooGo attend des précisions pour poursuivre l’examen. Répondez au formulaire correspondant à chaque signalement.</p></div></div>
  {items.map(item=>{const questions=fieldsFor(item.detection_rule,item.reasons||[]);return <article key={item.id} className="space-y-4 rounded-xl border bg-background p-4">
   <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-semibold">{item.subject||"Vérification d’un signalement"}</p><p className="mt-1 text-xs text-muted-foreground">{item.detection_rule==="inbound_email_phishing"?"Sécurité des e-mails":item.detection_rule==="inbound_chat_phishing"?"Sécurité des conversations":"Vérification de contenu"} · {new Date(item.created_at).toLocaleDateString("fr-FR")}</p></div><span className="rounded-full border px-2.5 py-1 text-xs">{item.severity==="critical"?"Priorité critique":item.severity==="high"?"Priorité élevée":"Examen standard"}</span></div>
   <div className="rounded-lg bg-muted/40 p-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Éléments à clarifier</p><ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{(item.reasons||[]).map((reason,i)=><li key={i}>{reason}</li>)}</ul>{typeof item.evidence?.brand==="string"&&<p className="mt-2 text-sm">Marque détectée : <strong>{String(item.evidence.brand)}</strong></p>}</div>
   <div className="space-y-3">{questions.map(q=><label key={q.key} className="block space-y-1.5 text-sm font-medium">{q.label}<Textarea rows={3} value={answers[item.id]?.[q.key]||""} placeholder={q.hint} onChange={e=>setAnswers(old=>({...old,[item.id]:{...(old[item.id]||{}),[q.key]:e.target.value}}))}/></label>)}</div>
   <label className="block space-y-1.5 text-sm font-medium">Lien vers un justificatif (facultatif)<Input type="url" value={links[item.id]||""} onChange={e=>setLinks(old=>({...old,[item.id]:e.target.value}))} placeholder="https://…"/></label>
   <div className="rounded-lg border border-primary/15 bg-primary/[0.03] p-3 text-xs leading-5 text-muted-foreground"><ShieldCheck className="mr-1 inline h-3.5 w-3.5"/>Ne transmettez jamais de mot de passe, code OTP, code PIN, clé API ou donnée bancaire. Fournissez uniquement des explications et des justificatifs professionnels pertinents.</div>
   <Button className="w-full sm:w-auto" onClick={()=>void submit(item)} disabled={submitting===item.id}>{submitting===item.id?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:<FileCheck2 className="mr-2 h-4 w-4"/>}Transmettre les réponses à ElooGo</Button>
  </article>;})}
 </section>;
}

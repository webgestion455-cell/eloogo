import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { CheckCircle2, Star } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/support-satisfaction/$token")({
  head: () => ({ meta: [{ title: "Votre avis compte — ElooGo" }, { name: "description", content: "Partagez votre expérience avec l’équipe support ElooGo." }, { name: "robots", content: "noindex,nofollow" }] }),
  component: SupportSatisfactionPage,
});

function SupportSatisfactionPage() {
  const { token } = Route.useParams();
  const [rating,setRating]=useState(0);
  const [comment,setComment]=useState("");
  const [sending,setSending]=useState(false);
  const [result,setResult]=useState<"success"|"invalid"|null>(null);
  async function submit(event:React.FormEvent){
    event.preventDefault();if(rating<1||sending)return;setSending(true);
    try{const response=await fetch("/api/public/support-satisfaction",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token,rating,comment:comment.trim()||null})});if(!response.ok){setResult("invalid");return;}setResult("success");}
    catch{setResult("invalid");}finally{setSending(false);}
  }
  return <main className="flex min-h-[100dvh] flex-col bg-background">
    <header className="border-b px-5 py-5 text-center"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">ElooGo</p><h1 className="mt-2 text-xl font-semibold">Votre avis compte</h1></header>
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-5 py-10">
      {result==="success"?<div className="text-center"><CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600"/><h2 className="mt-4 text-xl font-semibold">Merci pour votre retour.</h2><p className="mt-2 text-sm text-muted-foreground">Votre évaluation a bien été transmise à l’équipe ElooGo.</p></div>:result==="invalid"?<div className="text-center"><h2 className="text-xl font-semibold">Ce lien n’est plus disponible.</h2><p className="mt-2 text-sm text-muted-foreground">Le questionnaire a déjà été rempli ou son délai de validité est dépassé.</p></div>:<form onSubmit={submit} className="space-y-6">
        <div><h2 className="text-xl font-semibold">Comment s’est passée votre expérience avec notre support ?</h2><p className="mt-2 text-sm text-muted-foreground">Votre réponse nous aide à améliorer la qualité de notre accompagnement.</p></div>
        <fieldset><legend className="mb-3 text-sm font-medium">Votre niveau de satisfaction</legend><div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Note de satisfaction">{[1,2,3,4,5].map(n=><button key={n} type="button" role="radio" aria-checked={rating===n} aria-label={n+" sur 5"} onClick={()=>setRating(n)} className={"grid h-12 w-12 place-items-center border-b-2 transition "+(rating>=n?"border-amber-500 text-amber-500":"border-transparent text-muted-foreground hover:text-amber-500")}><Star className="h-7 w-7" fill={rating>=n?"currentColor":"none"}/></button>)}</div><p className="mt-2 text-xs text-muted-foreground">{rating===1?"Très insatisfait":rating===2?"Insatisfait":rating===3?"Moyen":rating===4?"Satisfait":rating===5?"Très satisfait":"Sélectionnez une note de 1 à 5."}</p></fieldset>
        <label className="grid gap-2 text-sm font-medium">Un commentaire (facultatif)<textarea value={comment} onChange={e=>setComment(e.target.value)} maxLength={2000} rows={5} placeholder="Dites-nous ce qui s’est bien passé ou ce que nous pouvons améliorer…" className="w-full resize-y rounded-md border bg-background p-3 text-sm font-normal"/></label>
        <Button type="submit" disabled={rating<1||sending} className="w-full">{sending?"Envoi…":"Envoyer mon avis"}</Button>
      </form>}
    </div>
    <footer className="border-t px-5 py-4 text-center text-xs text-muted-foreground">ElooGo · Votre retour reste associé à votre demande de support.</footer>
  </main>;
}

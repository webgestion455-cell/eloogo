import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { GraduationCap, ShieldCheck, LogIn, CalendarDays, BookOpen, Wallet } from "lucide-react";
import { db } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route=createFileRoute("/portail-famille/$slug")({
  head:()=>({meta:[{title:"Portail famille — ElooGo"},{name:"description",content:"Suivi scolaire sécurisé des enfants."}]}),
  component:FamilyPortal,
});
type Family= {school:{name:string;slug:string;currency:string};guardian:{name:string;email:string};children:Array<{id:string;name:string;matricule:string;class:string|null;report_cards:Array<{period:string;average:number;rank:number;subjects:Array<{subject:string;average:number;coefficient:number}>}>;attendance:{absences:number;late:number};invoices:Array<{number:string;total:number;paid:number;balance:number;status:string;due_date:string|null}>}>};
function FamilyPortal(){
  const {slug}=Route.useParams();const [email,setEmail]=useState("");const [code,setCode]=useState("");const [family,setFamily]=useState<Family|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState("");
  async function login(e:FormEvent){e.preventDefault();setBusy(true);setError("");setFamily(null);try{const {data,error}=await (db as any).rpc("get_school_family_portal",{p_slug:slug,p_email:email.trim(),p_code:code.trim()});if(error)throw error;if(!data){setError("E-mail ou code incorrect. Vérifiez vos informations ou contactez l’établissement.");return;}setFamily(data as Family);}catch{setError("Le portail est momentanément indisponible. Réessayez dans quelques instants.");}finally{setBusy(false);}}
  return <main className="min-h-[100svh] bg-muted/30 px-3 py-6 sm:px-6 sm:py-10">
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <header className="rounded-3xl bg-primary p-5 text-primary-foreground sm:p-8"><div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-white/15"><GraduationCap className="h-6 w-6"/></span><div><p className="text-xs font-semibold uppercase tracking-[.16em] opacity-75">ElooGo · Éducation</p><h1 className="text-xl font-bold sm:text-2xl">Portail famille</h1></div></div><p className="mt-4 max-w-2xl text-sm leading-6 opacity-85">Retrouvez les informations scolaires de vos enfants, les bulletins publiés, les présences et la situation de scolarité depuis un seul espace sécurisé.</p></header>
      {!family?<form onSubmit={login} className="mx-auto max-w-lg space-y-4 rounded-3xl border bg-card p-5 shadow-sm sm:p-8">
        <div className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="h-5 w-5 text-primary"/>Connexion sécurisée</div>
        <div className="space-y-1.5"><Label htmlFor="family-email">Adresse e-mail du responsable</Label><Input id="family-email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="parent@exemple.com"/></div>
        <div className="space-y-1.5"><Label htmlFor="family-code">Code familial</Label><Input id="family-code" type="password" autoComplete="one-time-code" minLength={8} maxLength={40} required value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="Votre code reçu par e-mail"/></div>
        {error&&<p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={busy} className="w-full rounded-xl"><LogIn className="mr-2 h-4 w-4"/>{busy?"Vérification…":"Accéder à mon espace"}</Button>
        <p className="text-center text-xs leading-5 text-muted-foreground">Vous avez perdu votre code ? Contactez le secrétariat de votre établissement pour en recevoir un nouveau.</p>
      </form>:<>
        <div className="flex flex-col gap-2 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-xs text-muted-foreground">{family.school.name}</p><h2 className="font-semibold">Bonjour {family.guardian.name}</h2><p className="text-xs text-muted-foreground">{family.guardian.email}</p></div><Button variant="outline" onClick={()=>{setFamily(null);setCode("");}}>Se déconnecter</Button></div>
        {family.children.length===0?<div className="rounded-2xl border bg-card p-6 text-center text-sm text-muted-foreground">Aucun enfant n’est encore rattaché à ce compte. Contactez le secrétariat.</div>:<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{family.children.map(child=><section key={child.id} className="min-w-0 space-y-4 rounded-2xl border bg-card p-4 sm:p-5">
          <div className="min-w-0"><h3 className="truncate text-lg font-bold">{child.name}</h3><p className="text-sm text-muted-foreground">{child.class??"Classe non renseignée"} · {child.matricule}</p></div>
          <div className="grid grid-cols-2 gap-2"><div className="rounded-xl bg-muted/60 p-3"><CalendarDays className="mb-2 h-4 w-4 text-primary"/><p className="text-xl font-bold">{child.attendance.absences}</p><p className="text-xs text-muted-foreground">Absences</p></div><div className="rounded-xl bg-muted/60 p-3"><CalendarDays className="mb-2 h-4 w-4 text-primary"/><p className="text-xl font-bold">{child.attendance.late}</p><p className="text-xs text-muted-foreground">Retards</p></div></div>
          <div><h4 className="mb-2 flex items-center gap-2 text-sm font-semibold"><BookOpen className="h-4 w-4"/>Bulletins publiés</h4>{child.report_cards.length?child.report_cards.map((r,i)=><div key={i} className="mb-2 rounded-xl border p-3"><div className="flex items-center justify-between gap-2"><span className="text-sm font-medium">{r.period}</span><b>{Number(r.average).toFixed(2)}/20 · Rang {r.rank}</b></div><div className="mt-2 space-y-1">{r.subjects.map((s,j)=><div key={j} className="flex justify-between gap-2 text-xs text-muted-foreground"><span>{s.subject}</span><span>{Number(s.average).toFixed(2)}/20</span></div>)}</div></div>):<p className="text-xs text-muted-foreground">Aucun bulletin publié pour le moment.</p>}</div>
          <div><h4 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Wallet className="h-4 w-4"/>Scolarité</h4>{child.invoices.length?child.invoices.map((invoice,i)=><div key={i} className="mb-2 rounded-xl border p-3"><div className="flex items-center justify-between gap-2 text-sm"><b>{invoice.number}</b><span className="text-xs text-muted-foreground">{invoice.status}</span></div><div className="mt-2 grid grid-cols-3 gap-2 text-xs"><div>Total<b className="mt-1 block">{new Intl.NumberFormat("fr-FR").format(invoice.total)} {family.school.currency}</b></div><div>Payé<b className="mt-1 block">{new Intl.NumberFormat("fr-FR").format(invoice.paid)} {family.school.currency}</b></div><div>Solde<b className="mt-1 block">{new Intl.NumberFormat("fr-FR").format(invoice.balance)} {family.school.currency}</b></div></div>{invoice.due_date&&<p className="mt-2 text-xs text-muted-foreground">Échéance : {invoice.due_date}</p>}</div>):<p className="text-xs text-muted-foreground">Aucune facture disponible.</p>}</div>
        </section>)}</div>}
      </>}
      <footer className="pb-4 text-center text-xs text-muted-foreground">Portail famille sécurisé · {family?.school.name??"ElooGo"}</footer>
    </div>
  </main>;
}

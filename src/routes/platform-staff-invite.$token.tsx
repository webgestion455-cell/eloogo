import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ShieldCheck, LoaderCircle, Mail, LockKeyhole } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OtpPanel } from "@/components/auth/OtpPanel";
import { getPlatformStaffInvitation, startPlatformStaffInvitationSignup, resendPlatformStaffInvitationSignupCode, verifySignup } from "@/lib/otp.functions";

export const Route = createFileRoute("/platform-staff-invite/$token")({
  head: () => ({ meta: [{ title: "Invitation équipe ElooGo" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: PlatformStaffInvitePage,
});

function PlatformStaffInvitePage() {
  const { token } = Route.useParams();
  const [loading,setLoading] = useState(true);
  const [invite,setInvite] = useState<{valid:boolean;email?:string;displayName?:string;departments?:string[];professionalTitle?:string|null}|null>(null);
  const [mode,setMode] = useState<"signup"|"login">("signup");
  const [name,setName] = useState("");
  const [password,setPassword] = useState("");
  const [busy,setBusy] = useState(false);
  const [otp,setOtp] = useState<{code:string;state:"idle"|"checking"|"error"|"success";msg?:string}|null>(null);
  useEffect(()=>{ getPlatformStaffInvitation({data:{token}}).then(v=>{setInvite(v); if(v.valid){setName(v.displayName??""); supabase.auth.getUser().then(({data})=>{if(data.user?.email?.toLowerCase()===v.email?.toLowerCase()) setMode("login");});}}).catch(()=>setInvite({valid:false})).finally(()=>setLoading(false)); },[token]);
  async function accept() {
    if (!invite?.email) return;
    const {data:userData,error:userError}=await supabase.auth.getUser();
    if(userError||!userData.user||userData.user.email?.toLowerCase()!==invite.email.toLowerCase()) { toast.error("Connectez-vous avec l’adresse e-mail invitée."); return; }
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));
    const tokenHash=[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,"0")).join("");
    const {error}=await supabase.rpc("accept_platform_staff_invitation",{p_token_hash:tokenHash});
    if(error){toast.error(error.message.includes("email_mismatch")?"Cette invitation ne correspond pas à votre adresse e-mail.":error.message.includes("email_not_verified")?"Vérifiez d’abord votre adresse e-mail avec le code reçu.":"L’invitation est invalide, expirée ou déjà utilisée.");setOtp(null);return;}
    toast.success("Adresse vérifiée et accès équipe activé.");
    window.location.replace((invite.departments ?? []).includes("recruitment") ? "/admin-opportunites" : "/staff");
  }
  async function submit(e:React.FormEvent){
    e.preventDefault(); if(!invite?.email)return; setBusy(true);
    try {
      if(mode==="signup"){
        if(password.length<8) throw new Error("Le mot de passe doit contenir au moins 8 caractères.");
        const r=await startPlatformStaffInvitationSignup({data:{token,password,name:name.trim()||invite.displayName||"Collaborateur"}});
        if(!r.ok){if(r.reason==="account_exists"){setMode("login");toast.info("Un compte existe déjà pour cette adresse. Connectez-vous avec ce compte.");return;} throw new Error(r.reason==="rate_limited"?"Trop de demandes. Patientez avant de réessayer.":"Impossible d’envoyer le code de vérification.");}
        setOtp({code:"",state:"idle"}); toast.success("Code envoyé par e-mail.");
      } else {
        const {error}=await supabase.auth.signInWithPassword({email:invite.email,password});
        if(error) throw new Error("Identifiants incorrects. Vérifiez votre mot de passe.");
        await accept();
      }
    } catch(e){toast.error(e instanceof Error?e.message:"Une erreur est survenue.");} finally{setBusy(false);}
  }
  async function checkCode(code:string){
    if(!invite?.email)return; setOtp({code,state:"checking"});
    const r=await verifySignup({data:{email:invite.email.toLowerCase(),code}});
    if(!r.ok){setOtp({code:"",state:"error",msg:r.reason==="invalid"?`Code incorrect. ${r.left??0} essai(s) restant(s).`:r.reason==="too_many"?"Trop d’essais. Demandez un nouveau code.":"Code expiré. Demandez un nouveau code."});return;}
    setOtp({code,state:"success"});
    const {error}=await supabase.auth.signInWithPassword({email:invite.email,password});
    if(error){toast.error("Adresse vérifiée. Connectez-vous pour terminer l’activation.");setMode("login");setOtp(null);return;}
    await accept();
  }
  if(loading)return <div className="flex min-h-screen items-center justify-center"><LoaderCircle className="h-8 w-8 animate-spin"/></div>;
  if(!invite?.valid)return <div className="flex min-h-screen items-center justify-center p-5"><div className="max-w-md text-center"><ShieldCheck className="mx-auto h-12 w-12 text-muted-foreground"/><h1 className="mt-4 text-2xl font-bold">Invitation invalide ou expirée</h1><p className="mt-2 text-sm text-muted-foreground">Demandez à l’administrateur ElooGo de vous envoyer une nouvelle invitation.</p><Link to="/auth"><Button className="mt-5">Retour à la connexion</Button></Link></div></div>;
  const departmentLabels: Record<string,string> = {
    support: "Direction du support client",
    customer_success: "Expérience et réussite client",
    security: "Cybersécurité et anti-phishing",
    compliance: "Conformité et contrôle interne",
    technical: "Support technique et infrastructure",
    product: "Produit et innovation",
    finance: "Direction financière et comptabilité",
    operations: "Opérations et administration plateforme",
    planning: "Planification et gestion de projets",
    communications: "Communication institutionnelle et relations publiques",
    marketing: "Marketing et acquisition",
    sales_partnerships: "Développement commercial et partenariats",
    human_resources: "Ressources humaines et administration du personnel",
    recruitment: "Recrutement et gestion des talents",
  };
  return <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 px-4 py-10 sm:py-14">
    <div aria-hidden="true" className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-pink-200/40 blur-3xl"/>
    <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 -right-20 h-80 w-80 rounded-full bg-violet-200/40 blur-3xl"/>
    <section className="relative w-full max-w-lg overflow-hidden rounded-[28px] border border-slate-200/80 bg-white shadow-[0_28px_90px_-38px_rgba(15,23,42,.28)]">
      <header className="bg-slate-950 px-6 py-6 text-white sm:px-8">
        <div className="flex items-center justify-between gap-3">
          <div className="text-[25px] font-extrabold tracking-[-1.2px]">Eloo<span className="text-pink-400">Go</span></div>
          <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[1.5px] text-slate-200">Équipe plateforme</span>
        </div>
        <p className="mt-5 text-xs font-semibold uppercase tracking-[2px] text-pink-300">Invitation officielle</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-[28px]">Bienvenue dans l’équipe ElooGo</h1>
        <p className="mt-2 max-w-sm text-sm leading-6 text-slate-300">Votre invitation est personnelle. Suivez les étapes pour vérifier votre adresse et activer votre accès sécurisé.</p>
      </header>
      <div className="px-5 py-6 sm:px-8 sm:py-8">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-pink-100 text-pink-700">1</span>
          <span>Invitation personnalisée</span><span className="h-px flex-1 bg-slate-200"/>
          <span className="grid h-6 w-6 place-items-center rounded-full bg-slate-100 text-slate-500">2</span>
          <span>Vérification & accès</span>
        </div>
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-pink-100 text-pink-700"><ShieldCheck className="h-5 w-5"/></div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">Invitation destinée à</p>
            <p className="mt-1 break-all text-sm text-slate-600">{invite.email}</p>
            {invite.displayName&&<p className="mt-1 text-xs text-slate-500">{invite.displayName}</p>}
          </div>
        </div>
        <div className="mt-4 rounded-2xl border border-pink-100 bg-pink-50/60 p-4">
          <p className="text-[11px] font-bold uppercase tracking-[1.4px] text-pink-700">Votre affectation</p>
          {invite.professionalTitle&&<p className="mt-2 text-sm font-semibold text-slate-900">{invite.professionalTitle}</p>}
          <div className="mt-3 flex flex-wrap gap-2">{(invite.departments??[]).map(d=><span key={d} className="rounded-full border border-pink-100 bg-white px-3 py-1.5 text-xs font-medium text-slate-700">{departmentLabels[d]??d}</span>)}</div>
          <p className="mt-3 text-xs leading-5 text-slate-500">Votre tableau de bord affichera uniquement les outils et dossiers autorisés pour ces départements.</p>
        </div>
        {otp ? <OtpPanel email={invite.email} state={otp.state} msg={otp.msg} onComplete={checkCode}
          onResend={async()=>{const r=await resendPlatformStaffInvitationSignupCode({data:{token}});if(r.ok)toast.success("Un nouveau code vient d’être envoyé.");else toast.error(r.reason==="rate_limited"?"Patientez avant de demander un nouveau code.":"Impossible de renvoyer le code. Recommencez la vérification.");}}
          onBack={()=>setOtp(null)} />
        : <form onSubmit={submit} className="mt-6 space-y-4">
          {mode==="signup"&&<div className="space-y-1.5"><Label htmlFor="staff-name">Nom complet</Label><Input id="staff-name" value={name} onChange={e=>setName(e.target.value)} required autoComplete="name" placeholder="Votre nom et prénom" className="h-11 rounded-xl"/></div>}
          <div className="space-y-1.5"><Label htmlFor="staff-email">Adresse e-mail</Label><div className="relative"><Mail className="absolute left-3 top-3.5 h-4 w-4 text-slate-400"/><Input id="staff-email" className="h-11 rounded-xl pl-9" value={invite.email} disabled/></div></div>
          <div className="space-y-1.5"><Label htmlFor="staff-password">{mode==="signup"?"Choisir un mot de passe":"Mot de passe de votre compte ElooGo"}</Label><div className="relative"><LockKeyhole className="absolute left-3 top-3.5 h-4 w-4 text-slate-400"/><Input id="staff-password" className="h-11 rounded-xl pl-9" type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} autoComplete={mode==="signup"?"new-password":"current-password"} placeholder="8 caractères minimum"/></div></div>
          <Button className="h-12 w-full rounded-xl bg-pink-600 text-sm font-semibold hover:bg-pink-700" disabled={busy}>{busy?<LoaderCircle className="mr-2 h-4 w-4 animate-spin"/>:null}{mode==="signup"?"Continuer et vérifier mon adresse":"Se connecter et accepter l’invitation"}</Button>
          <button type="button" className="w-full py-1 text-sm font-medium text-slate-500 underline-offset-4 hover:text-pink-700 hover:underline" onClick={()=>setMode(mode==="signup"?"login":"signup")}>{mode==="signup"?"J’ai déjà un compte ElooGo":"Je dois créer mon compte"}</button>
          {mode==="login"&&<button type="button" className="w-full text-sm text-slate-500 underline underline-offset-4" disabled={busy} onClick={()=>{window.location.href="/auth?mode=forgot";}}>Mot de passe oublié ?</button>}
        </form>}
        <div className="mt-6 flex items-start gap-2 border-t border-slate-100 pt-5 text-xs leading-5 text-slate-500"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"/><p>Votre accès ne sera activé qu’après vérification de l’adresse e-mail et acceptation de cette invitation. Le lien est personnel et temporaire.</p></div>
      </div>
    </section>
  </main>;
}

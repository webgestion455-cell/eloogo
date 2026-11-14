import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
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
  const navigate = useNavigate();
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
    if(error){toast.error(error.message.includes("email_mismatch")?"Cette invitation ne correspond pas à votre adresse e-mail.":"L’invitation est invalide, expirée ou déjà utilisée.");return;}
    toast.success("Adresse vérifiée et accès équipe activé.");
    window.location.href="/app";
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
  return <main className="flex min-h-screen items-center justify-center bg-muted/20 p-4"><section className="w-full max-w-md rounded-3xl border bg-card p-7 shadow-soft"><div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-pink/10 text-pink"><ShieldCheck className="h-7 w-7"/></div><h1 className="mt-4 text-center text-2xl font-bold">Rejoindre l’équipe ElooGo</h1><p className="mt-2 text-center text-sm text-muted-foreground">Invitation destinée à <b className="break-all">{invite.email}</b></p><div className="mt-5 rounded-xl bg-muted/50 p-3 text-sm"><p className="font-semibold">Départements attribués</p><p className="mt-1 text-muted-foreground">{(invite.departments??[]).map(d=>({support:"Support entreprises",recruitment:"Recrutement & partenariats",finance:"Finance",operations:"Opérations plateforme",product:"Technique & produit"} as Record<string,string>)[d]??d).join(" · ")}</p>{invite.professionalTitle&&<p className="mt-2 text-xs text-muted-foreground">Fonction : <strong className="text-foreground">{invite.professionalTitle}</strong></p>}</div>
  {otp?<OtpPanel email={invite.email} state={otp.state} msg={otp.msg} onComplete={checkCode} onResend={async()=>{const r=await resendPlatformStaffInvitationSignupCode({data:{token}});if(r.ok)toast.success("Un nouveau code vient d’être envoyé.");else toast.error(r.reason==="rate_limited"?"Patientez avant de demander un nouveau code.":"Impossible de renvoyer le code. Recommencez la vérification.")}} onBack={()=>setOtp(null)}/>:<form onSubmit={submit} className="mt-6 space-y-4">{mode==="signup"&&<div className="space-y-1.5"><Label htmlFor="staff-name">Nom complet</Label><Input id="staff-name" value={name} onChange={e=>setName(e.target.value)} required autoComplete="name"/></div>}<div className="space-y-1.5"><Label htmlFor="staff-email">Adresse e-mail</Label><div className="relative"><Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground"/><Input id="staff-email" className="pl-9" value={invite.email} disabled /></div></div><div className="space-y-1.5"><Label htmlFor="staff-password">{mode==="signup"?"Créer un mot de passe":"Mot de passe du compte ElooGo"}</Label><div className="relative"><LockKeyhole className="absolute left-3 top-3 h-4 w-4 text-muted-foreground"/><Input id="staff-password" className="pl-9" type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={8} autoComplete={mode==="signup"?"new-password":"current-password"}/></div></div><Button className="w-full" disabled={busy}>{busy?<LoaderCircle className="mr-2 h-4 w-4 animate-spin"/>:null}{mode==="signup"?"Vérifier mon adresse e-mail":"Se connecter et accepter"}</Button><button type="button" className="w-full text-sm text-muted-foreground underline" onClick={()=>setMode(mode==="signup"?"login":"signup")}>{mode==="signup"?"J’ai déjà un compte ElooGo":"Je dois créer mon compte"}</button>{mode==="login"&&<button type="button" className="w-full text-sm text-muted-foreground underline underline-offset-4" disabled={busy} onClick={()=>{window.location.href="/auth?mode=forgot";}}>Mot de passe oublié ?</button>}</form>}<p className="mt-5 text-center text-xs text-muted-foreground">Lien personnel et temporaire · Ne le partagez pas.</p></section></main>;
}

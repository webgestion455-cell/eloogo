import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/Logo";
import { AuthOrb, MailFly } from "@/components/motion/Anim";
import { OtpPanel } from "@/components/auth/OtpPanel";
import { startSignup, verifySignup, startPasswordReset, completePasswordReset } from "@/lib/otp.functions";
import { ThemeToggle } from "@/lib/theme";
import { ShieldCheck, Lock, Globe2 } from "lucide-react";

const search = z.object({ mode: z.enum(["signin", "signup", "forgot"]).optional(), next: z.string().optional(), tiktok_token: z.string().optional(), tiktok_error: z.string().optional() });

export const Route = createFileRoute("/auth")({
  validateSearch: search,
  head: () => ({
    meta: [
      { title: "Connexion — ElooGo" },
      { name: "description", content: "Connectez-vous ou créez votre espace ElooGo." },
      { property: "og:title", content: "Connexion — ElooGo" },
      { property: "og:description", content: "Connectez-vous ou créez votre espace ElooGo." },
    ],
  }),
  component: AuthPage,
});

function safeNext(n?: string) {
  return n && n.startsWith("/") && !n.startsWith("//") ? n : "/app";
}

function AuthPage() {
  const { mode: m, next, tiktok_token, tiktok_error } = Route.useSearch();
  const [mode, setMode] = useState(m ?? "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [otp, setOtp] = useState<{ code: string; state: "idle" | "checking" | "error" | "success"; msg?: string } | null>(null);
  const [resetStage, setResetStage] = useState<"email" | "code" | "password" | "done">("email");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  async function checkCode(code: string) {
    setOtp({ code, state: "checking" });
    const r = await verifySignup({ data: { email, code } });
    if (!r.ok) {
      const msg = r.reason === "invalid" ? `Code incorrect. ${r.left ?? 0} essai(s) restant(s).` : r.reason === "too_many" ? "Trop d'essais. Demandez un nouveau code." : "Code expiré. Demandez un nouveau code.";
      setOtp({ code: "", state: "error", msg });
      return;
    }
    setOtp({ code, state: "success" });
    await new Promise((res) => setTimeout(res, 1400));
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) { toast.error("Compte activé. Connectez-vous."); setOtp(null); setMode("signin"); }
    // the auth listener redirects to the dashboard
  }
  const navigate = useNavigate();

  useEffect(() => {
    if (tiktok_error) {
      const messages: Record<string, string> = {
        denied: "La connexion TikTok a été annulée.",
        state: "La vérification de sécurité TikTok a échoué. Recommencez.",
        config: "La connexion TikTok est momentanément indisponible.",
        exchange: "TikTok n'a pas pu valider la connexion.",
        profile: "Impossible de récupérer le profil TikTok.",
        account: "Impossible de préparer votre compte ElooGo.",
        session: "Impossible d'ouvrir votre session. Réessayez.",
        temporary: "Le service TikTok est temporairement indisponible.",
      };
      toast.error(messages[tiktok_error] || "La connexion TikTok a échoué.");
      window.history.replaceState(null, "", "/auth");
    }
  }, [tiktok_error]);

  useEffect(() => {
    if (!tiktok_token) return;
    let active = true;
    supabase.auth.verifyOtp({ token_hash: tiktok_token, type: "magiclink" }).then(({ error }) => {
      if (!active) return;
      window.history.replaceState(null, "", "/auth");
      if (error) toast.error("La création de votre session TikTok a échoué. Recommencez.");
    }).catch(() => {
      if (active) toast.error("Impossible d'ouvrir votre session TikTok.");
    });
    return () => { active = false; };
  }, [tiktok_token]);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) navigate({ to: safeNext(next) as "/app" });
    });
    const { data } = supabase.auth.onAuthStateChange((e, s) => {
      if (e === "SIGNED_IN" && s) navigate({ to: safeNext(next) as "/app" });
    });
    return () => data.subscription.unsubscribe();
  }, [navigate, next]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "signup") {
        if (password.length < 8) throw new Error("Le mot de passe doit contenir au moins 8 caractères.");
        const r = await startSignup({ data: { email, password, name } });
        if (r.ok) { setOtp({ code: "", state: "idle" }); return; }
        if (r.reason === "rate_limited") throw new Error("Trop de demandes. Patientez un instant avant de redemander un code.");
        // Code emails not configured yet: fall back to the standard confirmation link.
        const { error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin + "/app", data: { full_name: name } } });
        if (error) throw error;
        setSent("Si cette adresse est valide, un email de confirmation vient d'être envoyé. Cliquez sur le lien pour activer votre compte.");
      } else if (mode === "forgot") {
        const result = await startPasswordReset({ data: { email } });
        if (!result.ok) throw new Error(result.reason === "rate_limited" ? "Trop de demandes. Patientez 30 secondes avant de réessayer." : "Le service de vérification est temporairement indisponible.");
        setResetStage("code");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw new Error("Identifiants incorrects ou compte non confirmé.");
      }
    } catch (err) {
      toast.error(err instanceof Error && !err.message.includes("rate") ? err.message : "Trop de tentatives. Patientez un instant.");
    } finally {
      setBusy(false);
    }
  }

  async function finishPasswordReset() {
    if (newPassword.length < 8) { toast.error("Le mot de passe doit contenir au moins 8 caractères."); return; }
    if (newPassword !== confirmPassword) { toast.error("Les deux mots de passe ne correspondent pas."); return; }
    setBusy(true);
    try {
      const result = await completePasswordReset({ data: { email, code: resetCode, password: newPassword } });
      if (!result.ok) {
        const msg = result.reason === "invalid" ? "Code incorrect. " + (result.left ?? 0) + " essai(s) restant(s)." : result.reason === "too_many" ? "Trop d’essais. Demandez un nouveau code." : result.reason === "expired" ? "Code expiré. Recommencez la demande." : "Impossible de modifier le mot de passe pour le moment.";
        toast.error(msg); if (result.reason === "expired" || result.reason === "too_many") setResetStage("email"); return;
      }
      setResetStage("done"); setPassword(""); setNewPassword(""); setConfirmPassword(""); toast.success("Mot de passe réinitialisé. Vous pouvez vous connecter.");
    } catch { toast.error("La réinitialisation a échoué. Réessayez."); } finally { setBusy(false); }
  }

  async function google() {
    // Direct Supabase Auth OAuth: Google -> Supabase callback -> back to /auth, where the listener redirects.
    const r = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/auth${next ? `?next=${encodeURIComponent(safeNext(next))}` : ""}` } });
    if (r.error) toast.error("Connexion Google impossible pour le moment.");
  }

  const title = mode === "signup" ? "Créer votre compte" : mode === "forgot" ? "Mot de passe oublié" : "Bon retour";

  return (
    <div className="grid min-h-screen md:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-hero p-10 text-primary-foreground md:flex md:flex-col md:justify-between dark:text-foreground">
        <div className="pointer-events-none absolute inset-0 bg-pink-glow opacity-60" />
        <div className="relative"><Logo inverted /></div>
        <div className="relative">
          <p className="text-4xl font-semibold leading-tight tracking-tight">L'infrastructure numérique<br /><span className="text-pink-gradient">de votre entreprise.</span></p>
          <ul className="mt-8 space-y-3 text-sm opacity-80">
            <li className="flex items-center gap-3"><Globe2 className="h-4 w-4" />Site public, dashboard et modules métier en quelques minutes</li>
            <li className="flex items-center gap-3"><ShieldCheck className="h-4 w-4" />Données isolées par entreprise, permissions vérifiées côté serveur</li>
            <li className="flex items-center gap-3"><Lock className="h-4 w-4" />Connexion sécurisée, email vérifié, protection anti-force brute</li>
          </ul>
        </div>
        <p className="relative text-xs opacity-60">© ElooGo</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="flex items-center justify-between"><span className="md:hidden"><Logo /></span><ThemeToggle className="ml-auto" /></div>
          <div className="mt-6 flex justify-center text-foreground">{sent || mode === "forgot" ? <MailFly className="h-24 w-24" /> : <AuthOrb className="h-24 w-24" />}</div>
          <h1 className="mt-4 text-center text-3xl font-semibold text-foreground">{title}</h1>
          <p className="mt-2 text-center text-sm text-muted-foreground">{mode === "signup" ? "Créez votre compte, puis votre espace entreprise en 2 minutes." : mode === "forgot" ? "Récupérez votre accès avec un code sécurisé envoyé par e-mail." : "Connectez-vous pour accéder à vos espaces."}</p>
          {mode === "forgot" && resetStage === "code" ? (
            <OtpPanel email={email} state="idle" onComplete={(code) => { setResetCode(code); setResetStage("password"); }} onResend={async () => { const r = await startPasswordReset({ data: { email } }); toast[r.ok ? "success" : "error"](r.ok ? "Nouveau code envoyé." : "Patientez avant de redemander un code."); }} onBack={() => setResetStage("email")} />
          ) : mode === "forgot" && resetStage === "password" ? (
            <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); void finishPasswordReset(); }}>
              <p className="text-sm text-muted-foreground">Code saisi pour <strong>{email}</strong>. Choisissez votre nouveau mot de passe.</p>
              <div className="space-y-1.5"><Label htmlFor="new-pw">Nouveau mot de passe</Label><Input id="new-pw" type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required /></div>
              <div className="space-y-1.5"><Label htmlFor="confirm-pw">Confirmer le mot de passe</Label><Input id="confirm-pw" type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required /></div>
              <Button className="w-full" disabled={busy}>{busy ? "Mise à jour…" : "Enregistrer le nouveau mot de passe"}</Button>
              <Button type="button" variant="link" className="w-full" onClick={() => setResetStage("email")}>Recommencer</Button>
            </form>
          ) : mode === "forgot" && resetStage === "done" ? (
            <div className="mt-6 rounded-xl border bg-card p-5 text-center"><ShieldCheck className="mx-auto h-10 w-10 text-primary"/><p className="mt-3 font-semibold">Mot de passe mis à jour</p><p className="mt-1 text-sm text-muted-foreground">Votre compte est prêt. Connectez-vous avec votre nouveau mot de passe.</p><Button className="mt-4 w-full" onClick={() => { setMode("signin"); setResetStage("email"); }}>Retour à la connexion</Button></div>
          ) : otp ? (
            <OtpPanel email={email} state={otp.state} msg={otp.msg} onComplete={checkCode}
              onResend={async () => { const r = await startSignup({ data: { email, password, name } }); toast[r.ok ? "success" : "error"](r.ok ? "Nouveau code envoyé." : "Patientez avant de redemander un code."); setOtp({ code: "", state: "idle" }); }}
              onBack={() => setOtp(null)} />
          ) : sent ? (
            <div className="mt-6 rounded-xl border bg-card p-5 text-sm text-foreground">{sent}
              <Button variant="link" className="mt-2 px-0" onClick={() => { setSent(null); setMode("signin"); }}>Retour à la connexion</Button>
            </div>
          ) : (
            <>
              {mode !== "forgot" && (
                <>
                  <Button type="button" variant="outline" className="mt-6 w-full" onClick={google}>Continuer avec Google</Button>\n                  <Button type="button" variant="outline" className="mt-2 w-full" onClick={() => { window.location.assign("/api/public/tiktok-auth"); }}>Continuer avec TikTok</Button>
                  <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />ou<span className="h-px flex-1 bg-border" /></div>
                </>
              )}
              <form onSubmit={submit} className="space-y-4">
                {mode === "signup" && (
                  <div className="space-y-1.5"><Label htmlFor="name">Nom complet</Label><Input id="name" placeholder="Ex. Awa Koné" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} /></div>
                )}
                <div className="space-y-1.5"><Label htmlFor="email">Email</Label><Input id="email" type="email" placeholder="vous@entreprise.com" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
                {mode !== "forgot" && (
                  <div className="space-y-1.5"><Label htmlFor="pw">Mot de passe</Label><Input id="pw" type="password" placeholder={mode === "signup" ? "8 caractères minimum" : "Votre mot de passe"} autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === "signup" ? 8 : 1} /></div>
                )}
                <Button type="submit" className="w-full" disabled={busy}>{busy ? "Patientez…" : mode === "signup" ? "Créer mon compte" : mode === "forgot" ? "Envoyer le code" : "Se connecter"}</Button>
              </form>
              <div className="mt-6 flex flex-col gap-1 text-sm">
                {mode === "signin" && <button type="button" className="text-left text-muted-foreground hover:text-foreground" onClick={() => { setResetStage("email"); setResetCode(""); setMode("forgot"); }}>Mot de passe oublié ?</button>}
                {mode !== "signup" ? (
                  <button type="button" className="text-left font-medium text-primary" onClick={() => setMode("signup")}>Pas encore de compte ? Créer un espace</button>
                ) : (
                  <button type="button" className="text-left font-medium text-primary" onClick={() => setMode("signin")}>Déjà un compte ? Se connecter</button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

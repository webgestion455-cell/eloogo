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
import { startSignup, verifySignup, startPasswordReset, completePasswordReset, startSocialEmailOtp, completeSocialEmailOtp } from "@/lib/otp.functions";
import { ThemeToggle } from "@/lib/theme";
import { ShieldCheck, Lock, Globe2, Fingerprint } from "lucide-react";

const search = z.object({ mode: z.enum(["signin", "signup", "forgot"]).optional(), next: z.string().optional() });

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
  const { mode: m, next } = Route.useSearch();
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
  const [socialEmailRequired, setSocialEmailRequired] = useState(false);
  const [socialEmail, setSocialEmail] = useState("");
  const [socialOtpSent, setSocialOtpSent] = useState(false);
  const [socialOtpState, setSocialOtpState] = useState<"idle" | "checking" | "error" | "success">("idle");
  const [socialOtpMessage, setSocialOtpMessage] = useState<string | undefined>();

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
    const routeUser = (user: import("@supabase/supabase-js").User | null) => {
      if (!user) return;
      if (!user.email && (user.app_metadata?.provider === "facebook" || user.app_metadata?.providers?.includes("facebook"))) {
        setSocialEmailRequired(true);
        return;
      }
      navigate({ to: safeNext(next) as "/app" });
    };
    supabase.auth.getUser().then(({ data }) => routeUser(data.user));
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session) routeUser(session.user);
      if (event === "USER_UPDATED" && session?.user?.email) navigate({ to: safeNext(next) as "/app" });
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

  async function sendSocialEmailCode() {
    const { data } = await supabase.auth.getSession();
    if (!data.session) { toast.error("Votre session a expiré. Recommencez la connexion Facebook."); return; }
    setBusy(true);
    try {
      const result = await startSocialEmailOtp({ data: { accessToken: data.session.access_token, email: socialEmail } });
      if (!result.ok) {
        const messages: Record<string, string> = {
          email_in_use: "Cette adresse e-mail est déjà associée à un autre compte ElooGo.",
          rate_limited: "Veuillez patienter avant de demander un nouveau code.",
          not_configured: "Le service d'envoi d'e-mails est momentanément indisponible.",
          unauthorized: "La session Facebook a expiré. Recommencez la connexion.",
          provider_error: "Impossible d'envoyer le code pour le moment.",
        };
        toast.error(messages[result.reason] ?? "Impossible d'envoyer le code.");
        return;
      }
      setSocialOtpSent(true);
      setSocialOtpState("idle");
      toast.success("Code de vérification envoyé à votre adresse e-mail.");
    } finally { setBusy(false); }
  }

  async function verifySocialEmailCode(code: string) {
    const { data } = await supabase.auth.getSession();
    if (!data.session) { setSocialOtpState("error"); setSocialOtpMessage("Votre session a expiré. Recommencez la connexion."); return; }
    setSocialOtpState("checking");
    const result = await completeSocialEmailOtp({ data: { accessToken: data.session.access_token, email: socialEmail, code } });
    if (!result.ok) {
      const messages: Record<string, string> = {
        invalid: "Code incorrect. " + (result.left ?? 0) + " essai(s) restant(s).",
        expired: "Code expiré. Demandez-en un nouveau.",
        too_many: "Trop de tentatives. Demandez un nouveau code.",
        email_in_use: "Cette adresse est déjà associée à un autre compte ElooGo.",
        unauthorized: "Votre session a expiré. Recommencez la connexion.",
        provider_error: "La vérification a échoué. Réessayez.",
      };
      setSocialOtpState("error");
      setSocialOtpMessage(messages[result.reason] ?? "La vérification a échoué.");
      return;
    }
    setSocialOtpState("success");
    await supabase.auth.refreshSession();
    navigate({ to: safeNext(next) as "/app" });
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

  async function startSocialLogin(provider: "google" | "facebook" | "custom:instagram-login" | "custom:tiktok-login") {
    setBusy(true);
    try {
      const redirect = new URL("/auth", window.location.origin);
      if (next) redirect.searchParams.set("next", safeNext(next));
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: redirect.toString(),
          // Facebook must explicitly return the user's email for Supabase Auth.
          // Google keeps its existing default scopes and behavior.
          ...(provider === "facebook" ? { scopes: "email" } : {}),
        },
      });
      if (error) throw error;
    } catch (error) {
      const providerLabel = provider === "custom:instagram-login" ? "Instagram" : provider === "custom:tiktok-login" ? "TikTok" : provider === "facebook" ? "Facebook" : "Google";
      toast.error(`Connexion ${providerLabel} impossible. Vérifiez que le fournisseur est activé et configuré dans Supabase Authentication.`);
      setBusy(false);
    }
  }

  async function google() {
    await startSocialLogin("google");
  }

  async function facebook() {
    await startSocialLogin("facebook");
  }

  async function instagram() {
    await startSocialLogin("custom:instagram-login");
  }

  async function tiktok() {
    await startSocialLogin("custom:tiktok-login");
  }

  async function signInWithBiometricPasskey() {
    if (!window.isSecureContext || !("PublicKeyCredential" in window)) {
      toast.error("La connexion biométrique nécessite un navigateur compatible et une connexion HTTPS.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPasskey();
      if (error) throw error;
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      toast.error(/passkey_disabled/i.test(message)
        ? "La connexion par clé biométrique doit d’abord être activée dans Supabase Authentication → Passkeys."
        : /not found|credential/i.test(message)
          ? "Aucune clé d’accès correspondante. Connectez-vous avec votre méthode habituelle puis ajoutez-en une dans les paramètres Super Admin."
          : "La connexion biométrique a échoué ou a été annulée.");
    } finally {
      setBusy(false);
    }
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
          {socialEmailRequired ? (
            <div className="mt-6 space-y-4">
              {!socialOtpSent ? (
                <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void sendSocialEmailCode(); }}>
                  <div className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
                    Facebook n'a pas transmis votre adresse e-mail. Pour sécuriser votre compte ElooGo, indiquez une adresse à laquelle vous avez accès. Nous vous enverrons un code de vérification.
                  </div>
                  <div className="space-y-1.5"><Label htmlFor="social-email">Votre adresse e-mail</Label><Input id="social-email" type="email" autoComplete="email" placeholder="vous@exemple.com" value={socialEmail} onChange={(e) => setSocialEmail(e.target.value)} required /></div>
                  <Button type="submit" className="w-full" disabled={busy}>{busy ? "Envoi du code…" : "Recevoir mon code"}</Button>
                </form>
              ) : (
                <OtpPanel email={socialEmail} state={socialOtpState} msg={socialOtpMessage}
                  onComplete={(code) => { void verifySocialEmailCode(code); }}
                  onResend={() => { void sendSocialEmailCode(); }}
                  onBack={() => { setSocialOtpSent(false); setSocialOtpState("idle"); setSocialOtpMessage(undefined); }} />
              )}
            </div>
          ) : mode === "forgot" && resetStage === "code" ? (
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
                  <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Button type="button" variant="outline" className="w-full min-h-11 justify-center gap-2" onClick={google} disabled={busy}>
                      <svg aria-hidden="true" viewBox="0 0 48 48" className="h-5 w-5 shrink-0">
                        <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11c-.5 2.5-1.9 4.6-4.1 6v5h6.7c3.9-3.6 6-8.8 6-14.7z"/>
                        <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.7-5c-1.8 1.2-4.1 2-6.8 2-5.2 0-9.6-3.5-11.2-8.2H5.9v5.2C9.2 39.6 16 44 24 44z"/>
                        <path fill="#FBBC05" d="M12.8 28c-.4-1.2-.7-2.6-.7-4s.2-2.8.7-4v-5.2H5.9C4.5 17.6 3.7 20.7 3.7 24s.8 6.4 2.2 9.2l6.9-5.2z"/>
                        <path fill="#EA4335" d="M24 11.8c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 5.8 29.5 4 24 4 16 4 9.2 8.4 5.9 14.8l6.9 5.2c1.6-4.7 6-8.2 11.2-8.2z"/>
                      </svg>
                      {busy ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-current/25 border-t-current" /> Redirection…</> : "Continuer avec Google"}
                    </Button>
                    <Button type="button" variant="outline" className="w-full min-h-11 justify-center gap-2" onClick={facebook} disabled={busy}>
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0">
                        <circle cx="12" cy="12" r="12" fill="#1877F2"/>
                        <path fill="#fff" d="M13.5 20v-7h2.35l.35-2.73H13.5V8.53c0-.79.22-1.33 1.35-1.33h1.44V4.76c-.25-.03-1.1-.11-2.1-.11-2.08 0-3.5 1.27-3.5 3.6v2.02H8.34V13h2.35v7h2.81Z"/>
                      </svg>
                      {busy ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-current/25 border-t-current" /> Redirection…</> : "Continuer avec Facebook"}
                    </Button>
                    <Button type="button" variant="outline" className="w-full min-h-11 justify-center gap-2" onClick={instagram} disabled={busy}>
                      <span className="flex h-5 w-5 items-center justify-center rounded-md bg-gradient-to-tr from-amber-400 via-pink-500 to-violet-600 text-[10px] font-bold text-white">◎</span>
                      {busy ? "Redirection…" : "Continuer avec Instagram"}
                    </Button>
                    <Button type="button" variant="outline" className="w-full min-h-11 justify-center gap-2" onClick={tiktok} disabled={busy}>
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-black text-xs font-bold text-white">♪</span>
                      {busy ? "Redirection…" : "Continuer avec TikTok"}
                    </Button>
                  </div>
                  {mode === "signin" && <Button type="button" variant="outline" className="mt-3 w-full min-h-11 justify-center gap-2" onClick={() => void signInWithBiometricPasskey()} disabled={busy}><Fingerprint className="h-5 w-5" />Se connecter avec une clé biométrique</Button>}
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

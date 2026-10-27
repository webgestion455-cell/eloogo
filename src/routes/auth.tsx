import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/Logo";
import { AuthOrb, MailFly } from "@/components/motion/Anim";
import { OtpPanel } from "@/components/auth/OtpPanel";
import { startSignup, verifySignup } from "@/lib/otp.functions";
import { authenticateDevice, completeOAuthDeviceApproval, requestOAuthDeviceApproval, verifyTurnstile } from "@/lib/turnstile.functions";
import { TurnstileWidget } from "@/components/security/TurnstileWidget";
import { ThemeToggle } from "@/lib/theme";
import { ShieldCheck, Lock, Globe2 } from "lucide-react";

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
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const [deviceChallenge, setDeviceChallenge] = useState(false);
  const [deviceCode, setDeviceCode] = useState("");
  const [oauthChallenge, setOauthChallenge] = useState(false);
  const [oauthUserId, setOauthUserId] = useState("");
  const oauthGateInProgress = useRef(false);
  const [sent, setSent] = useState<string | null>(null);
  const [otp, setOtp] = useState<{ code: string; state: "idle" | "checking" | "error" | "success"; msg?: string } | null>(null);

  async function checkCode(code: string) {
    setOtp({ code, state: "checking" });
    const r = await verifySignup({ data: { email, code } });
    if (!r.ok) {
      const msg = r.reason === "invalid" ? `Code incorrect. ${r.left ?? 0} essai(s) restant(s).` : r.reason === "too_many" ? "Trop d'essais. Demandez un nouveau code." : "Code expiré. Demandez un nouveau code.";
      setOtp({ code: "", state: "error", msg });
      return;
    }
    setOtp({ code, state: "success" });
    await new Promise((res) => setTimeout(res, 1000));
    setOtp(null);
    setPassword("");
    setMode("signin");
    toast.success("Adresse confirmée. Connectez-vous pour valider votre appareil.");
  }
  const navigate = useNavigate();

  useEffect(() => {
    let alive = true;
    const finishLogin = () => { if (alive) navigate({ to: safeNext(next) as "/app" }); };
    const handleSession = async (session: NonNullable<Awaited<ReturnType<typeof supabase.auth.getSession>>["data"]["session"]>) => {
      const provider = session.user.app_metadata?.provider ?? session.user.identities?.[0]?.provider;
      if (provider !== "google") { finishLogin(); return; }
      if (oauthGateInProgress.current) return;
      oauthGateInProgress.current = true;
      try {
        const identity = deviceIdentity();
        const result = await requestOAuthDeviceApproval({ data: { accessToken: session.access_token, ...identity } });
        if (result.status === "trusted") { finishLogin(); return; }
        setOauthChallenge(true);
        setOauthUserId(result.status === "challenge_sent" ? result.userId : session.user.id);
        setEmail(result.status === "challenge_sent" ? result.email : session.user.email ?? "");
        setDeviceChallenge(true);
        setDeviceCode("");
        await supabase.auth.signOut();
        toast.success("Un code de confirmation a été envoyé par e-mail. Confirmez cet appareil pour continuer.");
      } catch {
        await supabase.auth.signOut();
        toast.error("Impossible de confirmer cet appareil. Réessayez de vous connecter.");
      } finally {
        oauthGateInProgress.current = false;
      }
    };
    void supabase.auth.getSession().then(({ data }) => { if (alive && data.session) void handleSession(data.session); });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session) void handleSession(session);
    });
    return () => { alive = false; data.subscription.unsubscribe(); };
  }, [navigate, next]);

  function deviceIdentity() {
    let id = "";
    try { id = window.localStorage.getItem("eloogo:device-id") || ""; if (!/^[0-9a-f-]{36}$/i.test(id)) { id = crypto.randomUUID(); window.localStorage.setItem("eloogo:device-id", id); } }
    catch { id = crypto.randomUUID(); }
    const ua = navigator.userAgent || "";
    const label = /Android/i.test(ua) ? "Appareil Android" : /iPhone|iPad/i.test(ua) ? "Appareil Apple" : /Windows/i.test(ua) ? "Ordinateur Windows" : /Mac OS/i.test(ua) ? "Ordinateur Mac" : "Navigateur web";
    return { deviceId: id, deviceLabel: label, userAgent: ua.slice(0, 500) };
  }

  function changeMode(value: "signin" | "signup" | "forgot") {
    setMode(value); setDeviceChallenge(false); setDeviceCode(""); setCaptchaToken(""); setCaptchaResetKey((key) => key + 1);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!captchaToken) { toast.error("Validez d’abord la vérification de sécurité."); return; }
    setBusy(true);
    try {
      if (oauthChallenge) {
        await verifyTurnstile({ data: { token: captchaToken, action: "login" } });
        const identity = deviceIdentity();
        const result = await completeOAuthDeviceApproval({ data: { userId: oauthUserId, ...identity, code: deviceCode } });
        if (!result.ok) throw new Error("Code invalide ou expiré. Vérifiez le code reçu par e-mail.");
        setOauthChallenge(false); setDeviceChallenge(false); setDeviceCode("");
        toast.success("Appareil confirmé. Cliquez sur « Continuer avec Google » pour terminer la connexion.");
      } else if (mode === "signup") {
        if (password.length < 8) throw new Error("Le mot de passe doit contenir au moins 8 caractères.");
        const r = await startSignup({ data: { email, password, name, turnstileToken: captchaToken } });
        if (r.ok) { setOtp({ code: "", state: "idle" }); return; }
        if (r.reason === "rate_limited") throw new Error("Trop de demandes. Patientez un instant avant de redemander un code.");
        // Code emails not configured yet: fall back to the standard confirmation link.
        const { error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin + "/app", data: { full_name: name } } });
        if (error) throw error;
        setSent("Si cette adresse est valide, un email de confirmation vient d'être envoyé. Cliquez sur le lien pour activer votre compte.");
      } else if (mode === "forgot") {
        await verifyTurnstile({ data: { token: captchaToken, action: "forgot_password" } });
        await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
        setSent("Si un compte existe pour cette adresse, vous recevrez un lien de réinitialisation.");
      } else {
        const result = await authenticateDevice({ data: { email, password, ...deviceIdentity(), token: captchaToken, code: deviceChallenge ? deviceCode : undefined } });
        if (result.status === "challenge_sent" || result.status === "challenge_pending") {
          setDeviceChallenge(true); setDeviceCode(""); toast.success("Un code de confirmation a été envoyé à votre adresse e-mail."); return;
        }
        if (result.status === "challenge_invalid") throw new Error("Code invalide ou expiré. Vérifiez le code reçu par e-mail.");
        if (result.status !== "authenticated" || !result.session) throw new Error("Identifiants incorrects ou compte non confirmé.");
        const { error } = await supabase.auth.setSession(result.session);
        if (error) throw new Error("Connexion impossible. Réessayez.");
        setDeviceChallenge(false); setDeviceCode("");
      }
    } catch (err) {
      toast.error(err instanceof Error && !err.message.includes("rate") ? err.message : "Trop de tentatives. Patientez un instant.");
    } finally {
      setBusy(false); setCaptchaToken(""); setCaptchaResetKey((key) => key + 1);
    }
  }

  async function google() {
    if (!captchaToken) return toast.error("Validez d’abord la vérification de sécurité.");
    try { await verifyTurnstile({ data: { token: captchaToken, action: "login" } }); }
    catch { toast.error("Vérification de sécurité impossible. Réessayez."); return; }
    const r = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/auth${next ? `?next=${encodeURIComponent(safeNext(next))}` : ""}` } });
    if (r.error) toast.error("Connexion Google impossible pour le moment.");
    setCaptchaToken(""); setCaptchaResetKey((key) => key + 1);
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
          <p className="mt-2 text-center text-sm text-muted-foreground">{mode === "signup" ? "Créez votre compte, puis votre espace entreprise en 2 minutes." : mode === "forgot" ? "Indiquez l'email de votre compte, nous vous envoyons un lien." : "Connectez-vous pour accéder à vos espaces."}</p>
          {!sent && <div className="mt-5"><TurnstileWidget action={mode === "signup" ? "signup" : mode === "forgot" ? "forgot_password" : "login"} resetKey={captchaResetKey} onToken={setCaptchaToken} /></div>}
          {otp ? (
            <OtpPanel email={email} state={otp.state} msg={otp.msg} onComplete={checkCode}
              onResend={async () => { if (!captchaToken) { toast.error("Validez la vérification de sécurité avant de redemander un code."); return; } const r = await startSignup({ data: { email, password, name, turnstileToken: captchaToken } }); toast[r.ok ? "success" : "error"](r.ok ? "Nouveau code envoyé." : "Patientez avant de redemander un code."); setOtp({ code: "", state: "idle" }); }}
              onBack={() => setOtp(null)} />
          ) : sent ? (
            <div className="mt-6 rounded-xl border bg-card p-5 text-sm text-foreground">{sent}
              <Button variant="link" className="mt-2 px-0" onClick={() => { setSent(null); setMode("signin"); }}>Retour à la connexion</Button>
            </div>
          ) : (
            <>
              {mode !== "forgot" && !oauthChallenge && (
                <>
                  <Button type="button" variant="outline" className="mt-6 w-full" onClick={google} disabled={busy || !captchaToken || oauthChallenge}>Continuer avec Google</Button>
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
                {mode === "signin" && deviceChallenge && <div className="space-y-1.5"><Label htmlFor="device-code">Code de confirmation envoyé par e-mail</Label><Input id="device-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" value={deviceCode} onChange={(e) => setDeviceCode(e.target.value.replace(/\D/g, "").slice(0, 6))} required /><p className="text-xs text-muted-foreground">{oauthChallenge ? "Après confirmation, cliquez de nouveau sur Continuer avec Google. Le code expire dans 10 minutes." : "Ce nouvel appareil doit être confirmé. Le code expire dans 10 minutes."}</p></div>}
                <Button type="submit" className="w-full" disabled={busy || !captchaToken}>{busy ? "Patientez…" : mode === "signup" ? "Créer mon compte" : mode === "forgot" ? "Envoyer le lien" : oauthChallenge ? "Confirmer l’appareil" : deviceChallenge ? "Confirmer l’appareil et se connecter" : "Se connecter"}</Button>
              </form>
              <div className="mt-6 flex flex-col gap-1 text-sm">
                {mode === "signin" && <button type="button" className="text-left text-muted-foreground hover:text-foreground" onClick={() => changeMode("forgot")}>Mot de passe oublié ?</button>}
                {mode !== "signup" ? (
                  <button type="button" className="text-left font-medium text-primary" onClick={() => changeMode("signup")}>Pas encore de compte ? Créer un espace</button>
                ) : (
                  <button type="button" className="text-left font-medium text-primary" onClick={() => changeMode("signin")}>Déjà un compte ? Se connecter</button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

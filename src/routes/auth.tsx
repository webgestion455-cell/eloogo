import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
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
import { startInstagramAuthVerification, completeInstagramAuthVerification } from "@/lib/instagram-auth.functions";
import { ThemeToggle } from "@/lib/theme";
import { ShieldCheck, Lock, Globe2 } from "lucide-react";
import { MarketplaceAuthLayout } from "@/components/marketplace/MarketplaceLayouts";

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
  const isMarketplaceFlow = Boolean(next?.startsWith("/marketplace"));
  const [mode, setMode] = useState(m ?? "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [redirectingProvider, setRedirectingProvider] = useState<"Google" | "Facebook" | "Instagram" | "TikTok" | null>(null);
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
  const [instagramPending, setInstagramPending] = useState<string | null>(null);
  const [instagramUsername, setInstagramUsername] = useState("");
  const [instagramEmail, setInstagramEmail] = useState("");
  const [instagramName, setInstagramName] = useState("");
  const [instagramOtpSent, setInstagramOtpSent] = useState(false);
  const [instagramOtpState, setInstagramOtpState] = useState<"idle" | "checking" | "error" | "success">("idle");
  const [instagramOtpMessage, setInstagramOtpMessage] = useState<string | undefined>();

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

  // TikTok uses its own Web OAuth flow; it does not require a Supabase custom provider.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tokenHash = params.get("tiktok_token");
    const tiktokError = params.get("tiktok_error");
    if (!tokenHash && !tiktokError) return;

    window.history.replaceState({}, "", "/auth");
    if (tiktokError) {
      const messages: Record<string, string> = {
        denied: "La connexion TikTok a été annulée.",
        state: "La vérification de sécurité TikTok a échoué. Réessayez.",
        config: "La connexion TikTok n'est pas configurée sur le serveur.",
        exchange: "TikTok n'a pas pu valider l'autorisation. Réessayez.",
        profile: "Impossible de récupérer votre profil TikTok.",
        account: "Impossible de préparer votre compte ElooGo.",
        session: "Impossible d'ouvrir votre session ElooGo.",
        temporary: "La connexion TikTok est temporairement indisponible.",
      };
      toast.error(messages[tiktokError] || "La connexion TikTok a échoué.");
      return;
    }

    let active = true;
    setBusy(true);
    supabase.auth.verifyOtp({ token_hash: tokenHash!, type: "magiclink" })
      .then(({ error }) => {
        if (!active) return;
        if (error) toast.error("Impossible de finaliser la connexion TikTok. Réessayez.");
        setBusy(false);
      })
      .catch(() => {
        if (active) {
          toast.error("Impossible de finaliser la connexion TikTok. Réessayez.");
          setBusy(false);
        }
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tokenHash = params.get("instagram_token");
    const pendingId = params.get("instagram_pending");
    const username = params.get("instagram_username") || "";
    const instagramError = params.get("instagram_error");
    if (!tokenHash && !pendingId && !instagramError) return;

    window.history.replaceState({}, "", "/auth");
    if (instagramError) {
      const messages: Record<string, string> = {
        cancelled: "La connexion Instagram a été annulée.",
        professional_account_required: "Ce compte Instagram doit être un compte professionnel (Business ou Creator) pour utiliser la connexion officielle Meta.",
        temporarily_unavailable: "Instagram ne peut pas finaliser la connexion pour le moment. Réessayez.",
      };
      toast.error(messages[instagramError] || "La connexion Instagram a échoué.");
      return;
    }
    if (pendingId) {
      setInstagramPending(pendingId);
      setInstagramUsername(username);
      return;
    }
    if (tokenHash) {
      setBusy(true);
      supabase.auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" })
        .then(({ error }) => {
          if (error) toast.error("Instagram est reconnu, mais ElooGo n'a pas pu ouvrir votre session. Réessayez.");
          setBusy(false);
        })
        .catch(() => {
          toast.error("Impossible d'ouvrir votre session ElooGo via Instagram.");
          setBusy(false);
        });
    }
  }, []);

  async function sendInstagramVerification() {
    if (!instagramPending) return;
    setBusy(true);
    try {
      const result = await startInstagramAuthVerification({ data: {
        pendingId: instagramPending, email: instagramEmail, name: instagramName,
      } });
      if (!result.ok) {
        const messages: Record<string, string> = {
          expired: "La demande Instagram a expiré. Recommencez la connexion.",
          rate_limited: "Patientez avant de demander un nouveau code.",
          email_in_use: "Cette adresse ne peut pas être utilisée. Connectez-vous d'abord à votre compte ElooGo existant.",
          email_required: "L'adresse e-mail de votre compte ElooGo doit être vérifiée.",
          email_delivery: "Impossible d'envoyer le code de vérification. Réessayez.",
          unavailable: "Le service de connexion Instagram est temporairement indisponible.",
        };
        toast.error(messages[result.reason] || "La vérification Instagram a échoué.");
        return;
      }
      if ("tokenHash" in result && result.tokenHash) {
        const { error } = await supabase.auth.verifyOtp({ token_hash: result.tokenHash, type: "magiclink" });
        if (error) toast.error("Impossible d'ouvrir votre session ElooGo.");
        return;
      }
      setInstagramOtpSent(true);
      setInstagramOtpState("idle");
      toast.success("Un code de confirmation a été envoyé à votre adresse e-mail.");
    } catch {
      toast.error("Impossible de démarrer la vérification Instagram.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyInstagramCode(code: string) {
    if (!instagramPending) return;
    setInstagramOtpState("checking");
    const result = await completeInstagramAuthVerification({ data: {
      pendingId: instagramPending, email: instagramEmail, code,
    } });
    if (!result.ok) {
      const messages: Record<string, string> = {
        invalid: "Code incorrect. " + (result.left ?? 0) + " essai(s) restant(s).",
        expired: "Code expiré. Recommencez la connexion Instagram.",
        too_many: "Trop de tentatives. Recommencez la connexion Instagram.",
        identity_in_use: "Ce compte Instagram est déjà associé à un autre compte ElooGo.",
        account_mismatch: "La vérification du compte ElooGo a échoué.",
        unavailable: "La connexion Instagram est temporairement indisponible.",
      };
      setInstagramOtpState("error");
      setInstagramOtpMessage(messages[result.reason] || "La vérification a échoué.");
      return;
    }
    setInstagramOtpState("success");
    const { error } = await supabase.auth.verifyOtp({ token_hash: result.tokenHash, type: "magiclink" });
    if (error) {
      setInstagramOtpState("error");
      setInstagramOtpMessage("Votre compte est confirmé, mais la session n'a pas pu s'ouvrir. Recommencez la connexion.");
    }
  }

  useEffect(() => {
    let routing = false;
    const routeUser = async (user: import("@supabase/supabase-js").User | null) => {
      if (!user || routing) return;
      routing = true;
      try {
        // A platform staff account must never enter the business onboarding or dashboard.
        const { data: staffProfile, error: staffCheckError } = await supabase.rpc("my_platform_staff_profile");
        if (staffCheckError) {
          await supabase.auth.signOut({ scope: "local" });
          toast.error("Vérification des accès indisponible. Réessayez dans un instant.");
          return;
        }
        if (staffProfile && (staffProfile as { active?: boolean }).active) {
          await navigate({ to: "/platform-staff-login" });
          return;
        }
        const providers = [user.app_metadata?.provider, ...(Array.isArray(user.app_metadata?.providers) ? user.app_metadata.providers : [])]
          .filter((provider): provider is string => typeof provider === "string");
        const socialProviderWithoutEmail = providers.some((provider) =>
          provider === "facebook" || provider === "custom:tiktok-login"
        );
        if (!user.email && socialProviderWithoutEmail) {
          setSocialEmailRequired(true);
          return;
        }
        await navigate({ to: safeNext(next) as "/app" });
      } finally {
        routing = false;
      }
    };
    supabase.auth.getUser().then(({ data }) => { void routeUser(data.user); });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session) { void routeUser(session.user); }
      if (event === "USER_UPDATED" && session?.user?.email) { void routeUser(session.user); }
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
        const signupErrors: Record<string, string> = {
          rate_limited: "Trop de demandes. Patientez un instant avant de redemander un code.",
          not_configured: "La vérification sécurisée est temporairement indisponible. Réessayez dans quelques instants.",
          provider_error: "Le code de vérification n’a pas pu être envoyé. Votre compte n’est pas activé ; réessayez dans quelques instants.",
        };
        // Never fall back to a different confirmation mechanism: signup must remain OTP-gated.
        throw new Error(signupErrors[r.reason] || "La création sécurisée du compte a échoué. Réessayez.");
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
    if (!data.session) { toast.error("Votre session a expiré. Recommencez la connexion avec ce réseau."); return; }
    setBusy(true);
    try {
      const result = await startSocialEmailOtp({ data: { accessToken: data.session.access_token, email: socialEmail } });
      if (!result.ok) {
        const messages: Record<string, string> = {
          email_in_use: "Cette adresse e-mail est déjà associée à un autre compte ElooGo.",
          rate_limited: "Veuillez patienter avant de demander un nouveau code.",
          not_configured: "Le service d'envoi d'e-mails est momentanément indisponible.",
          unauthorized: "La session de connexion sociale a expiré. Recommencez.",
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

  async function startSocialLogin(provider: "google" | "facebook") {
    const providerLabel = provider === "facebook" ? "Facebook" : "Google";
    setRedirectingProvider(providerLabel);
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
      toast.error(`Connexion ${providerLabel} impossible. Vérifiez que le fournisseur est activé et configuré dans Supabase Authentication.`);
      setRedirectingProvider(null);
      setBusy(false);
    }
  }

  async function instagram() {
    setRedirectingProvider("Instagram");
    setBusy(true);
    window.location.assign("/api/public/instagram-auth");
  }

  async function google() {
    await startSocialLogin("google");
  }

  async function facebook() {
    await startSocialLogin("facebook");
  }


  async function tiktok() {
    setRedirectingProvider("TikTok");
    setBusy(true);
    window.location.assign("/api/public/tiktok-auth");
  }


  const title = mode === "signup" ? "Créer votre compte" : mode === "forgot" ? "Mot de passe oublié" : "Bon retour";

  const authContent = (
    <div className={isMarketplaceFlow ? "w-full" : "grid min-h-[100svh] md:grid-cols-2"}>
      <div className={isMarketplaceFlow ? "hidden" : "relative hidden overflow-hidden bg-hero p-10 text-primary-foreground md:flex md:flex-col md:justify-between dark:text-foreground"}>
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
      <div className={isMarketplaceFlow ? "w-full" : "flex items-start justify-center px-4 py-3 sm:items-center sm:p-6"}>
        <div className="w-full max-w-sm">
          <div className="flex items-center justify-between"><span className="md:hidden"><Logo /></span><ThemeToggle className="ml-auto" /></div>
          <div className="mt-2 flex justify-center text-foreground sm:mt-6">{sent || mode === "forgot" ? <MailFly className="h-14 w-14 sm:h-24 sm:w-24" /> : <AuthOrb className="h-14 w-14 sm:h-24 sm:w-24" />}</div>
          <h1 className="mt-2 text-center text-2xl font-semibold text-foreground sm:mt-4 sm:text-3xl">{title}</h1>
          <p className="mt-1 text-center text-sm text-muted-foreground sm:mt-2">{mode === "signup" ? "Créez votre compte, puis votre espace entreprise en 2 minutes." : mode === "forgot" ? "Récupérez votre accès avec un code sécurisé envoyé par e-mail." : "Connectez-vous pour accéder à vos espaces."}</p>
          {instagramPending ? (
            <div className="mt-6 space-y-4">
              {!instagramOtpSent ? (
                <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void sendInstagramVerification(); }}>
                  <div className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
                    {instagramUsername ? <>Compte Instagram détecté : <strong className="text-foreground">@{instagramUsername}</strong>. </> : null}
                    Pour sécuriser votre compte ElooGo, confirmez votre adresse e-mail. Elle servira aussi à récupérer votre accès.
                  </div>
                  <div className="space-y-1.5"><Label htmlFor="instagram-name">Nom complet</Label><Input id="instagram-name" autoComplete="name" placeholder="Votre nom" value={instagramName} onChange={(e) => setInstagramName(e.target.value)} maxLength={80} /></div>
                  <div className="space-y-1.5"><Label htmlFor="instagram-email">Adresse e-mail</Label><Input id="instagram-email" type="email" autoComplete="email" placeholder="vous@exemple.com" value={instagramEmail} onChange={(e) => setInstagramEmail(e.target.value)} required /></div>
                  <Button type="submit" className="w-full" disabled={busy}>{busy ? "Envoi du code…" : "Continuer avec Instagram"}</Button>
                  <Button type="button" variant="link" className="w-full" onClick={() => { setInstagramPending(null); setInstagramOtpSent(false); }}>Annuler</Button>
                </form>
              ) : (
                <OtpPanel email={instagramEmail} state={instagramOtpState} msg={instagramOtpMessage}
                  onComplete={(code) => { void verifyInstagramCode(code); }}
                  onResend={() => { void sendInstagramVerification(); }}
                  onBack={() => { setInstagramOtpSent(false); setInstagramOtpState("idle"); setInstagramOtpMessage(undefined); }} />
              )}
            </div>
          ) : socialEmailRequired ? (
            <div className="mt-6 space-y-4">
              {!socialOtpSent ? (
                <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void sendSocialEmailCode(); }}>
                  <div className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
                    Ce réseau n'a pas transmis votre adresse e-mail. Pour sécuriser votre compte ElooGo, indiquez une adresse à laquelle vous avez accès. Nous vous enverrons un code de vérification.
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
              {mode !== "forgot" && (
                <div className="mt-3 space-y-2 sm:mt-5 sm:space-y-3">
                  <div className="flex items-center gap-3 text-[11px] font-medium uppercase tracking-[.14em] text-muted-foreground"><span className="h-px flex-1 bg-border" />Ou continuer avec<span className="h-px flex-1 bg-border" /></div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button type="button" variant="outline" className="h-10 min-w-0 justify-center gap-2 px-2 text-xs" onClick={google} disabled={busy}>
                      <svg aria-hidden="true" viewBox="0 0 48 48" className="h-4 w-4 shrink-0"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11c-.5 2.5-1.9 4.6-4.1 6v5h6.7c3.9-3.6 6-8.8 6-14.7z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.7-5c-1.8 1.2-4.1 2-6.8 2-5.2 0-9.6-3.5-11.2-8.2H5.9v5.2C9.2 39.6 16 44 24 44z"/><path fill="#FBBC05" d="M12.8 28c-.4-1.2-.7-2.6-.7-4s.2-2.8.7-4v-5.2H5.9C4.5 17.6 3.7 20.7 3.7 24s.8 6.4 2.2 9.2l6.9-5.2z"/><path fill="#EA4335" d="M24 11.8c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 5.8 29.5 4 24 4 16 4 9.2 8.4 5.9 14.8l6.9 5.2c1.6-4.7 6-8.2 11.2-8.2z"/></svg>
                      Google
                    </Button>
                    <Button type="button" variant="outline" className="h-10 min-w-0 justify-center gap-2 px-2 text-xs" onClick={facebook} disabled={busy}>
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0"><circle cx="12" cy="12" r="12" fill="#1877F2"/><path fill="#fff" d="M13.5 20v-7h2.35l.35-2.73H13.5V8.53c0-.79.22-1.33 1.35-1.33h1.44V4.76c-.25-.03-1.1-.11-2.1-.11-2.08 0-3.5 1.27-3.5 3.6v2.02H8.34V13h2.35v7h2.81Z"/></svg>
                      Facebook
                    </Button>
                    <Button type="button" variant="outline" className="h-10 min-w-0 justify-center gap-2 px-2 text-xs" onClick={instagram} disabled={busy}>
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-gradient-to-tr from-amber-400 via-pink-500 to-violet-600 font-bold text-white">◎</span>
                      Instagram
                    </Button>
                    <Button type="button" variant="outline" className="h-10 min-w-0 justify-center gap-2 px-2 text-xs" onClick={tiktok} disabled={busy}>
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-black text-[10px] font-bold text-white">♪</span>
                      TikTok
                    </Button>
                  </div>
                </div>
              )}

              <div className="mt-3 flex flex-col gap-2 border-t border-border/70 pt-3 text-sm sm:mt-5 sm:gap-3 sm:pt-4">
                {mode === "signin" && <button type="button" className="self-end rounded-md px-2 py-1 font-semibold text-primary underline decoration-primary/40 underline-offset-4 transition-colors hover:bg-primary/5 hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" onClick={() => { setResetStage("email"); setResetCode(""); setMode("forgot"); }}>Mot de passe oublié ?</button>}
                {mode !== "signup" ? (
                  <p className="text-center text-muted-foreground">Pas encore de compte ? <button type="button" className="inline-flex min-h-9 items-center rounded-md px-2 font-bold text-primary underline decoration-primary/50 underline-offset-4 transition-colors hover:bg-primary/5 hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" onClick={() => setMode("signup")}>Créer un espace</button></p>
                ) : (
                  <p className="text-center text-muted-foreground">Déjà un compte ? <button type="button" className="inline-flex min-h-9 items-center rounded-md px-2 font-bold text-primary underline decoration-primary/50 underline-offset-4 transition-colors hover:bg-primary/5 hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" onClick={() => setMode("signin")}>Se connecter</button></p>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
  const redirectOverlay = redirectingProvider ? (
    <div
      className="fixed inset-0 z-[100] flex min-h-[100svh] items-center justify-center bg-background/95 px-6 text-foreground backdrop-blur-xl"
      role="status"
      aria-live="polite"
      aria-label={`Connexion sécurisée avec ${redirectingProvider}`}
    >
      <div className="flex w-full max-w-sm flex-col items-center text-center">
        <div className="relative mb-9 flex h-28 w-28 items-center justify-center">
          <div className="absolute inset-0 rounded-full border border-primary/10" />
          <div className="absolute inset-1 rounded-full border-2 border-primary/15" />
          <div className="absolute inset-1 rounded-full border-2 border-transparent border-t-primary border-r-primary/60 animate-spin" />
          <div className="absolute inset-4 rounded-full border border-primary/10" />
          <div className="absolute inset-4 rounded-full border-2 border-transparent border-b-primary/70 animate-[spin_1.8s_linear_infinite_reverse]" />
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-card shadow-lg ring-1 ring-border/70">
            <Logo />
          </div>
        </div>
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-primary">ElooGo · Authentification</p>
        <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">Connexion sécurisée</h2>
        <p className="mt-2 text-sm text-muted-foreground">Préparation de votre connexion avec {redirectingProvider}…</p>
        <div className="mt-7 flex items-center gap-2.5 rounded-full border border-border/70 bg-card/80 px-4 py-2.5 shadow-sm">
          <span className="h-2 w-2 animate-pulse rounded-full bg-primary" />
          <span className="text-xs font-medium text-muted-foreground">Redirection sécurisée en cours</span>
        </div>
        <p className="mt-6 max-w-xs text-xs leading-relaxed text-muted-foreground">Veuillez patienter quelques instants. Ne fermez pas cette fenêtre.</p>
      </div>
    </div>
  ) : null;

  return (
    <>
      {isMarketplaceFlow ? <MarketplaceAuthLayout>{authContent}</MarketplaceAuthLayout> : authContent}
      {redirectOverlay}
    </>
  );
}

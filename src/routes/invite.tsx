import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ShieldCheck,
  Building2,
  UserCheck,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Loader2,
  Lock,
  Mail,
  User,
  LogOut,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { OtpPanel } from "@/components/auth/OtpPanel";
import { startInvitationSignup, resendInvitationSignupCode, verifySignup, startInvitationPasswordReset, completeInvitationPasswordReset } from "@/lib/otp.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/invite")({
  head: () => ({
    meta: [
      { title: "Invitation d'équipe — ElooGo" },
      { name: "description", content: "Rejoignez l'équipe de votre entreprise sur ElooGo." },
    ],
  }),
  component: PublicInviteAcceptancePage,
});

export default function PublicInviteAcceptancePage() {
  const [tokenValue, setTokenValue] = useState<string | null>(null);
  const token = tokenValue ?? "";
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [invitation, setInvitation] = useState<{
    valid: boolean;
    email?: string;
    role?: string;
    tenant_name?: string;
    tenant_slug?: string;
    tenant_sector?: string;
    reason?: string;
  } | null>(null);

  const [currentUser, setCurrentUser] = useState<any | null>(null);
  const [mode, setMode] = useState<"register" | "login" | "forgot">("register");
  const [resetPassword, setResetPassword] = useState("");
  const [resetOtp, setResetOtp] = useState<{ state: "idle" | "checking" | "error" | "success"; msg?: string } | null>(null);
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState<{ code: string; state: "idle" | "checking" | "error" | "success"; msg?: string } | null>(null);

  // Keep the bearer token in the URL fragment; browsers never send fragments to the server.
  useEffect(() => {
    try { setTokenValue(decodeURIComponent(window.location.hash.slice(1))); } catch { setTokenValue(""); }
  }, []);

  // 1. Charger les détails de l'invitation et la session actuelle
  useEffect(() => {
    if (tokenValue === null) return;
    async function init() {
      if (!token) { setLoading(false); setInvitation({ valid: false, reason: "Lien d’invitation manquant ou invalide." }); return; }
      setLoading(true);
      try {
        const { data: userRes } = await supabase.auth.getUser();
        setCurrentUser(userRes?.user || null);

        // Appel RPC sécurisé pour prévisualiser l'invitation
        const { data: previewData, error: previewErr } = await (supabase.rpc as any)(
          "get_invitation_preview",
          { p_token: token }
        );

        if (previewErr) {
          console.error("Erreur RPC get_invitation_preview :", previewErr);
          setInvitation({ valid: false, reason: "Impossible de vérifier cette invitation pour le moment. Réessayez dans quelques instants." });
        } else if (!previewData || !previewData.valid) {
          setInvitation({
            valid: false,
            reason: (previewData as { reason?: string } | null)?.reason || "Invitation introuvable, déjà utilisée ou expirée.",
          });
        } else {
          setInvitation(previewData);
        }
      } catch (e) {
        console.error("Erreur chargement invitation:", e);
        setInvitation({ valid: false, reason: "Impossible de vérifier cette invitation pour le moment. Réessayez dans quelques instants." });
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [token, tokenValue]);

  // 2. Accepter l'invitation une fois authentifié
  async function acceptInviteNow() {
    setSubmitting(true);
    try {
      const { data, error } = await supabase.rpc("accept_invitation", { p_token: token });
      if (error) throw error;

      const slug = (data as { slug: string })?.slug || invitation?.tenant_slug;
      toast.success(`Félicitations ! Vous avez rejoint l'équipe de ${invitation?.tenant_name || "l'entreprise"}.`);

      // Redirection directe vers le dashboard de l'organisation — SANS passer par l'onboarding !
      window.location.href = `/app/${slug}`;
    } catch (err: any) {
      console.error("Erreur acceptation invitation:", err);
      toast.error(
        err.message?.includes("invalid_invitation")
          ? "Cette invitation est invalide ou ne correspond pas à l'adresse e-mail connectée."
          : "Erreur lors de l'acceptation de l'invitation. Veuillez réessayer."
      );
      setOtp(null);
      setSubmitting(false);
    }
  }


  async function sendPasswordReset() {
    if (resetPassword.length < 8) { toast.error("Le nouveau mot de passe doit comporter au moins 8 caractères."); return; }
    setSubmitting(true);
    try {
      const result = await startInvitationPasswordReset({ data: { token } });
      if (!result.ok) {
        const messages: Record<string, string> = { rate_limited: "Trop de demandes. Patientez avant de demander un nouveau code.", invalid_invitation: "Cette invitation est expirée ou déjà utilisée.", account_not_found: "Aucun compte confirmé ne correspond à cette invitation.", not_configured: "La vérification par e-mail est temporairement indisponible.", provider_error: "Impossible d’envoyer le code. Réessayez dans quelques instants." };
        toast.error(messages[result.reason] ?? "Impossible d’envoyer le code."); return;
      }
      setResetOtp({ state: "idle" });
      toast.success("Un code à 4 chiffres a été envoyé à votre adresse e-mail.");
    } catch (error) { console.error("Demande OTP mot de passe oublié invité :", error); toast.error("Impossible d’envoyer le code pour le moment."); }
    finally { setSubmitting(false); }
  }

  async function checkPasswordResetCode(code: string) {
    setResetOtp({ state: "checking" });
    try {
      const result = await completeInvitationPasswordReset({ data: { token, code, password: resetPassword } });
      if (!result.ok) {
        const msg = result.reason === "invalid" ? "Code incorrect. " + (result.left ?? 0) + " essai(s) restant(s)." : result.reason === "too_many" ? "Trop d’essais. Demandez un nouveau code." : result.reason === "expired" ? "Code expiré. Demandez un nouveau code." : "Impossible de réinitialiser ce mot de passe. Vérifiez votre invitation.";
        setResetOtp({ state: "error", msg }); return;
      }
      setResetOtp({ state: "success" });
      toast.success("Votre mot de passe a été réinitialisé. Vous pouvez maintenant vous connecter.");
      setTimeout(() => { setResetOtp(null); setResetPassword(""); setMode("login"); }, 1400);
    } catch (error) { console.error("Validation OTP mot de passe oublié invité :", error); setResetOtp({ state: "error", msg: "Vérification impossible. Réessayez." }); }
  }


  // Création du compte invité, vérification OTP Resend puis adhésion à l'entreprise.
  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!invitation?.email) return;
    if (password.length < 8) { toast.error("Le mot de passe doit comporter au moins 8 caractères."); return; }
    setSubmitting(true);
    try {
      const result = await startInvitationSignup({ data: { token, password, name: fullName.trim() || invitation.email.split("@")[0] || "Collaborateur" } });
      if (!result.ok) {
        if (result.reason === "account_exists") { toast.info("Un compte existe déjà pour cette adresse. Connectez-vous avec votre mot de passe."); setMode("login"); }
        else if (result.reason === "rate_limited") toast.error("Trop de demandes de code. Patientez avant de réessayer.");
        else if (result.reason === "invalid_invitation") toast.error("Cette invitation a expiré ou a déjà été utilisée. Demandez un nouveau lien.");
        else if (result.reason === "not_configured") toast.error("La vérification par e-mail est temporairement indisponible. Contactez l'administrateur.");
        else toast.error("Impossible d'envoyer le code de vérification. Réessayez dans un instant.");
        return;
      }
      setOtp({ code: "", state: "idle" });
      toast.success("Code de vérification envoyé à votre adresse e-mail.");
    } catch (err) { console.error("Erreur inscription OTP invité :", err); toast.error("Impossible de préparer votre compte. Vérifiez votre connexion puis réessayez."); }
    finally { setSubmitting(false); }
  }

  async function checkInvitationCode(code: string) {
    if (!invitation?.email) return;
    setOtp({ code, state: "checking" });
    try {
      const verified = await verifySignup({ data: { email: invitation.email, code } });
      if (!verified.ok) {
        const msg = verified.reason === "invalid" ? "Code incorrect. " + (verified.left ?? 0) + " essai(s) restant(s)." : verified.reason === "too_many" ? "Trop d'essais. Renvoyez un nouveau code." : "Code expiré. Demandez un nouveau code.";
        setOtp({ code: "", state: "error", msg }); return;
      }
      setOtp({ code, state: "success" });
      const { error } = await supabase.auth.signInWithPassword({ email: invitation.email.toLowerCase().trim(), password });
      if (error) { console.error("Connexion après OTP invité :", error); toast.error("Adresse vérifiée. Connectez-vous avec le mot de passe choisi pour terminer."); setOtp(null); setMode("login"); return; }
      await acceptInviteNow();
    } catch (error) { console.error("Erreur vérification OTP invité :", error); setOtp({ code: "", state: "error", msg: "Vérification impossible. Réessayez." }); }
  }

  async function resendInvitationCode() {
    try {
      const result = await resendInvitationSignupCode({ data: { token } });
      if (result.ok) { setOtp({ code: "", state: "idle" }); toast.success("Un nouveau code vient d'être envoyé."); }
      else if (result.reason === "rate_limited") toast.error("Veuillez patienter avant de demander un autre code.");
      else if (result.reason === "invalid_invitation") toast.error("Cette invitation n'est plus valide. Demandez un nouveau lien.");
      else if (result.reason === "account_exists") { setOtp(null); setMode("login"); toast.info("Ce compte est déjà vérifié. Connectez-vous pour rejoindre l'équipe."); }
      else toast.error("Impossible de renvoyer le code. Recommencez la création du compte ou contactez l'administrateur.");
    } catch (error) { console.error("Renvoi du code d'invitation :", error); toast.error("Le code n'a pas pu être renvoyé."); }
  }

  // 4. Connexion directe du membre invité
  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!invitation?.email) return;

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: invitation.email.toLowerCase().trim(),
        password,
      });

      if (error) throw error;

      // Connecté, on valide l'invitation
      await acceptInviteNow();
    } catch (err: any) {
      console.error("Erreur connexion invité:", err);
      toast.error("Identifiants incorrects. Veuillez vérifier votre mot de passe.");
      setSubmitting(false);
    }
  }

  // Déconnexion rapide si l'utilisateur est connecté avec le mauvais compte
  async function handleLogout() {
    await supabase.auth.signOut();
    setCurrentUser(null);
    toast.info("Vous avez été déconnecté. Vous pouvez maintenant vous connecter avec le bon compte.");
  }

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center p-4">
        <Loader2 className="h-10 w-10 animate-spin text-pink" />
        <p className="mt-4 text-sm text-muted-foreground">Vérification de votre invitation en cours…</p>
      </div>
    );
  }

  if (!invitation || !invitation.valid) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="mx-auto max-w-md w-full rounded-3xl border border-border bg-card p-8 text-center shadow-soft">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-destructive/10 text-destructive">
            <AlertCircle className="h-8 w-8" />
          </div>
          <h1 className="mt-5 text-2xl font-bold tracking-tight">
            {invitation?.reason?.toLowerCase().includes("vérifier") ? "Vérification temporairement impossible" : "Invitation introuvable ou expirée"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {invitation?.reason || "Ce lien d'invitation n'est plus valide, a déjà été utilisé ou a été annulé par l'administrateur."}
          </p>
          {invitation?.reason?.toLowerCase().includes("vérifier") && (
            <Button type="button" variant="outline" className="mt-4 w-full" onClick={() => window.location.reload()}>
              Réessayer
            </Button>
          )}
          <div className="mt-6">
            <Link to="/auth">
              <Button variant="outline" className="w-full">
                Aller à l'accueil ElooGo
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const emailMatches =
    currentUser &&
    invitation.email &&
    currentUser.email.toLowerCase() === invitation.email.toLowerCase();

  return (
    <div className="min-h-screen bg-muted/20 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-pink/30 bg-pink/10 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-pink">
            <ShieldCheck className="h-3.5 w-3.5" />
            Invitation Officielle
          </span>
          <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-foreground">
            Rejoignez l'équipe
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Vous avez été invité(e) à collaborer sur l'espace d'administration.
          </p>
        </div>

        {/* Carte Récapitulative de l'invitation */}
        <div className="mt-6 rounded-3xl border border-border bg-card p-6 shadow-soft">
          <div className="flex items-center gap-4 border-b border-border/60 pb-5">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-pink/10 text-pink font-bold text-lg">
              {invitation.tenant_name?.charAt(0) || "E"}
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-lg font-bold text-foreground">
                {invitation.tenant_name}
              </h3>
              <p className="text-xs text-muted-foreground capitalize">
                Secteur : {invitation.tenant_sector || "Établissement"}
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between rounded-xl bg-muted/40 p-2.5">
              <span className="text-xs text-muted-foreground">Rôle attribué :</span>
              <span className="font-semibold text-foreground uppercase tracking-wide text-xs bg-card px-2.5 py-1 rounded-lg border border-border">
                {invitation.role}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-muted/40 p-2.5">
              <span className="text-xs text-muted-foreground">E-mail invité :</span>
              <span className="font-mono text-xs font-semibold text-foreground truncate max-w-[200px]">
                {invitation.email}
              </span>
            </div>
          </div>

          {/* CAS 1 : L'utilisateur est connecté et l'e-mail correspond */}
          {currentUser && emailMatches && (
            <div className="mt-6 space-y-3">
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>Vous êtes connecté(e) avec l'adresse correspondante.</span>
              </div>
              <Button
                type="button"
                onClick={acceptInviteNow}
                disabled={submitting}
                className="w-full bg-pink text-white hover:bg-pink/90 h-11 text-sm font-semibold rounded-2xl shadow-soft"
              >
                {submitting ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="mr-2 h-4 w-4" />
                )}
                Accepter l'invitation et entrer
              </Button>
            </div>
          )}

          {/* CAS 2 : L'utilisateur est connecté mais avec une AUTRE adresse e-mail */}
          {currentUser && !emailMatches && (
            <div className="mt-6 space-y-3">
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
                <p className="font-semibold">Adresse e-mail différente détectée :</p>
                <p className="mt-1">
                  Vous êtes connecté avec <strong>{currentUser.email}</strong>, or l'invitation a été envoyée à{" "}
                  <strong>{invitation.email}</strong>.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={handleLogout}
                className="w-full h-10 rounded-2xl text-xs gap-2"
              >
                <LogOut className="h-4 w-4" />
                Se déconnecter pour accepter avec {invitation.email}
              </Button>
            </div>
          )}

          {/* CAS 3 : Aucun utilisateur connecté -> Formulaire direct d'inscription ou connexion */}
          {!currentUser && (
            <div className="mt-6">
              <div className="flex rounded-xl bg-muted p-1 mb-5">
                <button
                  type="button"
                  onClick={() => setMode("register")}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-all ${
                    mode === "register"
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Créer mon compte
                </button>
                <button
                  type="button"
                  onClick={() => setMode("login")}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-all ${
                    mode === "login"
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  J'ai déjà un mot de passe
                </button>
              </div>

              {resetOtp ? (
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">Saisissez le code reçu à <strong className="break-all text-foreground">{invitation.email}</strong> pour confirmer votre nouveau mot de passe.</p>
                  <OtpPanel email={invitation.email} state={resetOtp.state} msg={resetOtp.msg}
                    onComplete={checkPasswordResetCode} onResend={sendPasswordReset}
                    onBack={() => setResetOtp(null)} />
                </div>
              ) : otp ? (
                <OtpPanel email={invitation.email} state={otp.state} msg={otp.msg} showBack={false}
                  onComplete={checkInvitationCode} onResend={resendInvitationCode}
                  onBack={() => { setOtp(null); setMode("register"); }} />
              ) : mode === "forgot" ? (
                <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void sendPasswordReset(); }}>
                  <p className="text-sm text-muted-foreground">Choisissez un nouveau mot de passe. Un code à usage unique sera envoyé à <strong className="break-all text-foreground">{invitation.email}</strong>.</p>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Nouveau mot de passe</Label>
                    <Input type="password" autoComplete="new-password" minLength={8} required value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} placeholder="8 caractères minimum" className="rounded-xl" />
                  </div>
                  <Button type="submit" className="w-full" disabled={submitting}>{submitting ? "Envoi du code…" : "Recevoir mon code de vérification"}</Button>
                  <button type="button" className="w-full text-sm text-muted-foreground underline" onClick={() => setMode("login")}>Retour à la connexion</button>
                </form>
              ) : mode === "register" ? (
                <form onSubmit={handleRegister} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Votre nom complet</Label>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        required
                        type="text"
                        placeholder="Ex: Jean Dupont"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="pl-9 rounded-xl"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Adresse e-mail</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        disabled
                        type="email"
                        value={invitation.email}
                        className="pl-9 rounded-xl bg-muted cursor-not-allowed opacity-90"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Choisissez un mot de passe</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        required
                        type="password"
                        placeholder="••••••••"
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="pl-9 rounded-xl"
                      />
                    </div>
                    <p className="text-[11px] text-muted-foreground">Au moins 8 caractères. Un code à 4 chiffres sera envoyé pour vérifier votre adresse.</p>
                  </div>

                  <Button
                    type="submit"
                    disabled={submitting}
                    className="w-full bg-pink text-white hover:bg-pink/90 h-11 text-sm font-semibold rounded-2xl shadow-soft mt-2"
                  >
                    {submitting ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <ArrowRight className="mr-2 h-4 w-4" />
                    )}
                    Créer mon compte & Rejoindre l'équipe
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Adresse e-mail</Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        disabled
                        type="email"
                        value={invitation.email}
                        className="pl-9 rounded-xl bg-muted cursor-not-allowed opacity-90"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Votre mot de passe</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        required
                        type="password"
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="pl-9 rounded-xl"
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={submitting}
                    className="w-full bg-pink text-white hover:bg-pink/90 h-11 text-sm font-semibold rounded-2xl shadow-soft mt-2"
                  >
                    {submitting ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <ArrowRight className="mr-2 h-4 w-4" />
                    )}
                    Se connecter & Accéder à l'espace
                  </Button>
                  <button type="button" className="w-full text-left text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground" onClick={() => setMode("forgot")}>Mot de passe oublié ?</button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import { useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useShop } from "@/modules/shop/shop-context";

export const Route = createFileRoute("/shop/login")({
  validateSearch: (s: Record<string, unknown>): { next?: "admin" | "seller" } =>
    s["next"] === "admin" || s["next"] === "seller" ? { next: s["next"] } : {},
  component: LoginPage,
});

function LoginPage() {
  const { lang } = useShop();
  const { next } = Route.useSearch();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaChallenge, setMfaChallenge] = useState<{ factorId: string; challengeId: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fr = lang === "fr";

  const finish = () => {
    void navigate({
      to:
        next === "admin"
          ? "/shop/admin/disputes"
          : next === "seller"
            ? "/shop/seller/delivery"
            : "/shop",
    });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mfaChallenge) {
        const { error: verifyError } = await supabase.auth.mfa.verify({
          factorId: mfaChallenge.factorId,
          challengeId: mfaChallenge.challengeId,
          code: mfaCode.trim(),
        });
        if (verifyError) throw verifyError;
        const { data: assurance, error: assuranceError } =
          await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (assuranceError || assurance.currentLevel !== "aal2")
          throw new Error("MFA_ASSURANCE_NOT_ELEVATED");
        setMfaChallenge(null);
        setMfaCode("");
        finish();
        return;
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) throw signInError;

      if (next === "admin") {
        const { data: assurance, error: assuranceError } =
          await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (assuranceError) throw assuranceError;
        if (assurance.currentLevel !== "aal2" && assurance.nextLevel === "aal2") {
          const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
          if (factorsError) throw factorsError;
          const factor =
            factors.totp.find((item) => item.status === "verified") ??
            factors.phone.find((item) => item.status === "verified");
          if (!factor) throw new Error("MFA_FACTOR_UNAVAILABLE");
          const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({
            factorId: factor.id,
          });
          if (challengeError || !challenge?.id) throw challengeError ?? new Error("MFA_CHALLENGE_FAILED");
          setMfaChallenge({ factorId: factor.id, challengeId: challenge.id });
          return;
        }
        if (assurance.currentLevel !== "aal2") throw new Error("MFA_ASSURANCE_NOT_ELEVATED");
      }
      finish();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "";
      setError(
        message === "MFA_FACTOR_UNAVAILABLE"
          ? fr
            ? "Aucun facteur de vérification TOTP actif. Configurez la MFA sur votre compte ElooGo."
            : "No active TOTP verification factor. Configure MFA on your ElooGo account."
          : message === "MFA_ASSURANCE_NOT_ELEVATED"
            ? fr
              ? "La vérification multifacteur est obligatoire pour l’administration."
              : "Multi-factor verification is required for administration."
            : fr
              ? "E-mail, mot de passe ou code de vérification incorrect."
              : "Incorrect email, password, or verification code.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <h1 className="eg-display mb-6 text-3xl font-bold">
        {mfaChallenge ? (fr ? "Vérification de sécurité" : "Security verification") : fr ? "Connexion" : "Sign in"}
      </h1>
      <form onSubmit={(e) => void submit(e)} className="eg-card space-y-4 p-6">
        {!mfaChallenge ? (
          <>
            <div>
              <label className="eg-label" htmlFor="li-email">E-mail</label>
              <input
                id="li-email"
                className="eg-input"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label className="eg-label" htmlFor="li-pass">{fr ? "Mot de passe" : "Password"}</label>
              <input
                id="li-pass"
                className="eg-input"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </>
        ) : (
          <div>
            <label className="eg-label" htmlFor="li-mfa">
              {fr ? "Code de vérification à 6 chiffres" : "6-digit verification code"}
            </label>
            <input
              id="li-mfa"
              className="eg-input text-center tracking-[0.35em]"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value.replace(/\\D/g, "").slice(0, 6))}
            />
            <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
              {fr ? "Saisissez le code à 6 chiffres." : "Enter the 6-digit code."}
            </p>
          </div>
        )}
        {error ? <p role="alert" className="font-semibold" style={{ color: "var(--danger)" }}>{error}</p> : null}
        <button type="submit" disabled={busy || (Boolean(mfaChallenge) && mfaCode.length !== 6)} className="eg-ink-btn min-h-14 w-full rounded-full">
          {busy
            ? "…"
            : mfaChallenge
              ? fr ? "Vérifier le code" : "Verify code"
              : fr ? "Se connecter" : "Sign in"}
        </button>
        {mfaChallenge ? (
          <button type="button" className="w-full text-sm font-semibold underline" onClick={() => { setMfaChallenge(null); setMfaCode(""); }}>
            {fr ? "Revenir à la connexion" : "Back to sign in"}
          </button>
        ) : null}
      </form>
    </div>
  );
}

import { useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Logo } from "@/components/Logo";
import { OtpPanel } from "@/components/auth/OtpPanel";
import { supabase } from "@/integrations/supabase/client";
import { getTenantAdminMfaStatus, startTenantAdminMfa, verifyTenantAdminMfa } from "@/lib/tenant-admin-mfa.functions";

type GateState = "checking" | "sending" | "challenge" | "verified" | "error";
type OtpState = "idle" | "checking" | "error" | "success";

export function TenantAdminMfaGate({ slug, children }: { slug: string; children: ReactNode }) {
  const [state, setState] = useState<GateState>("checking");
  const [otpState, setOtpState] = useState<OtpState>("idle");
  const [emailHint, setEmailHint] = useState("");
  const [message, setMessage] = useState("Vérification de votre accès…");
  const queryClient = useQueryClient();

  async function token() {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.access_token) throw new Error("session_expired");
    return data.session.access_token;
  }

  async function sendCode() {
    setState("sending");
    setOtpState("idle");
    setMessage("Envoi du code sécurisé…");
    try {
      const accessToken = await token();
      const result = await startTenantAdminMfa({ data: { accessToken, slug } });
      if (!result.ok) {
        setMessage(result.reason === "rate_limited"
          ? "Trop de demandes. Patientez avant de demander un nouveau code."
          : result.reason === "email_missing"
            ? "Votre compte administrateur ne possède pas d’adresse e-mail. Ajoutez une adresse vérifiée ou contactez le support ElooGo."
            : "Impossible d’envoyer le code. Vérifiez la configuration e-mail ou réessayez.");
        setState("error");
        return;
      }
      if (result.emailHint) setEmailHint(result.emailHint);
      setMessage("");
      setState("challenge");
    } catch {
      setMessage("Votre session a expiré ou le service de vérification est momentanément indisponible.");
      setState("error");
    }
  }

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const accessToken = await token();
        const result = await getTenantAdminMfaStatus({ data: { accessToken, slug } });
        if (!active) return;
        if (result.available === false) {
          setMessage("ElooGo n’a pas pu retrouver votre appartenance à cet espace. Vos données sont intactes. Réessayez ou revenez à Mes espaces.");
          setState("error");
          return;
        }
        if (!result.required || result.verified) {
          // A previous session may have cached an empty permission list before
          // this session's MFA challenge was completed. Force a fresh role read.
          queryClient.removeQueries({ queryKey: ["tenant", slug] });
          setState("verified");
          return;
        }
        await sendCode();
      } catch {
        if (active) {
          setMessage("Impossible de vérifier votre accès sécurisé. Réessayez.");
          setState("error");
        }
      }
    })();
    return () => { active = false; };
  }, [slug, queryClient]);

  async function verifyCode(code: string) {
    if (otpState === "checking") return;
    setOtpState("checking");
    try {
      const accessToken = await token();
      const result = await verifyTenantAdminMfa({ data: { accessToken, slug, code } });
      if (!result.ok) {
        setMessage(result.reason === "too_many"
          ? "Trop de tentatives. Demandez un nouveau code."
          : result.reason === "expired"
            ? "Ce code a expiré. Demandez-en un nouveau."
            : "Ce code est incorrect. Vérifiez les chiffres et réessayez.");
        setOtpState("error");
        return;
      }
      setOtpState("success");
      queryClient.removeQueries({ queryKey: ["tenant", slug] });
      window.setTimeout(() => setState("verified"), 1100);
    } catch {
      setMessage("La vérification n’a pas abouti. Réessayez.");
      setOtpState("error");
    }
  }

  if (state === "verified") return <>{children}</>;

  const isLoading = state === "checking" || state === "sending";
  return (
    <div className="grid min-h-[100svh] md:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-hero p-10 text-primary-foreground md:flex md:flex-col md:justify-between dark:text-foreground">
        <div className="pointer-events-none absolute inset-0 bg-pink-glow opacity-60" />
        <div className="relative"><Logo inverted /></div>
        <div className="relative">
          <p className="text-4xl font-semibold leading-tight tracking-tight">Votre établissement<br /><span className="text-pink-gradient">en toute sécurité.</span></p>
          <ul className="mt-8 space-y-3 text-sm opacity-80">
            <li>Protection des données de l’établissement</li>
            <li>Vérification liée à votre session administrateur</li>
            <li>Accès sécurisé aux outils de gestion</li>
          </ul>
        </div>
        <p className="relative text-xs opacity-60">© ElooGo</p>
      </div>
      <div className="flex min-h-[100svh] items-center justify-center px-5 py-8 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-7 flex justify-center"><span className="md:hidden"><Logo /></span></div>
          {isLoading ? (
            <div className="flex min-h-64 flex-col items-center justify-center gap-4 text-center" role="status" aria-live="polite">
              <span className="h-10 w-10 animate-spin rounded-full border-[3px] border-primary/20 border-t-primary" />
              <div><p className="font-semibold text-foreground">Protection de votre espace</p><p className="mt-1 text-sm text-muted-foreground">{message}</p></div>
            </div>
          ) : state === "challenge" ? (
            <>
              <div className="mb-5 text-center"><div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-pink text-pink-foreground"><svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8"><path strokeLinecap="round" strokeLinejoin="round" d="M12 3 19 6v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3Z"/><path strokeLinecap="round" strokeLinejoin="round" d="m9 12 2 2 4-4"/></svg></div><h1 className="mt-4 text-2xl font-semibold tracking-tight text-foreground">Vérification en deux étapes</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Confirmez votre identité pour protéger les données de votre établissement.</p></div>
              <OtpPanel
                email={emailHint || "votre adresse administrateur"}
                digits={6}
                description="Saisissez le code sécurisé envoyé par e-mail."
                expiryText="Ce code expire après 10 minutes. La validation reste liée à votre session et à cet établissement pendant 12 heures."
                state={otpState}
                msg={message}
                successTitle="Accès sécurisé confirmé"
                successDescription="Ouverture de votre espace d’administration…"
                onComplete={(value) => { void verifyCode(value); }}
                onInput={() => { if (otpState === "error") { setOtpState("idle"); setMessage(""); } }}
                onResend={() => { void sendCode(); }}
                onBack={() => undefined}
                showBack={false}
              />
            </>
          ) : (
            <div className="space-y-5 py-4 text-center" role="alert">
              <p className="text-lg font-semibold text-foreground">Vérification indisponible</p>
              <p className="text-sm leading-6 text-destructive">{message}</p>
              <button type="button" onClick={() => void sendCode()} className="inline-flex min-h-11 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-90">Réessayer</button>
            </div>
          )}
          <p className="mt-6 text-center text-[11px] text-muted-foreground">Sécurité et confidentialité · ElooGo</p>
        </div>
      </div>
    </div>
  );
}

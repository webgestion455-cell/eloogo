import { useEffect, useState, type ReactNode } from "react";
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
        if (!result.required || result.verified) {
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
  }, [slug]);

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
      window.setTimeout(() => setState("verified"), 1100);
    } catch {
      setMessage("La vérification n’a pas abouti. Réessayez.");
      setOtpState("error");
    }
  }

  if (state === "verified") return <>{children}</>;

  const isLoading = state === "checking" || state === "sending";
  return (
    <main className="relative isolate flex min-h-[100svh] items-center justify-center overflow-hidden bg-background px-4 py-8 sm:px-6">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -left-28 -top-32 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute -bottom-36 -right-24 h-80 w-80 rounded-full bg-pink/10 blur-3xl" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,hsl(var(--primary)/.07),transparent_52%)]" />
      </div>
      <section className="w-full max-w-[min(100%,460px)] animate-in fade-in slide-in-from-bottom-3 duration-500">
        <div className="mb-6 flex justify-center"><Logo /></div>
        <div className="overflow-hidden rounded-[1.75rem] border border-border/70 bg-card/95 shadow-[0_24px_80px_-32px_hsl(var(--foreground)/.22)] backdrop-blur-xl">
          <div className="h-1 w-full bg-gradient-to-r from-primary via-pink to-primary/50" />
          <div className="p-5 sm:p-8">
            {isLoading ? (
              <div className="flex min-h-64 flex-col items-center justify-center gap-4 text-center" role="status" aria-live="polite">
                <span className="h-10 w-10 animate-spin rounded-full border-[3px] border-primary/20 border-t-primary" />
                <div><p className="font-semibold text-foreground">Protection de votre espace</p><p className="mt-1 text-sm text-muted-foreground">{message}</p></div>
              </div>
            ) : state === "challenge" ? (
              <OtpPanel
                email={emailHint || "votre adresse administrateur"}
                digits={6}
                title="Vérification en deux étapes"
                description="Pour protéger les données de votre établissement, saisissez le code sécurisé envoyé par e-mail."
                expiryText="Ce code expire après 10 minutes. La validation restera liée à votre session et à cet établissement pendant 12 heures."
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
            ) : (
              <div className="space-y-5 py-4 text-center" role="alert">
                <p className="text-lg font-semibold text-foreground">Vérification indisponible</p>
                <p className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm leading-6 text-destructive">{message}</p>
                <button type="button" onClick={() => void sendCode()} className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-90">Réessayer</button>
              </div>
            )}
          </div>
        </div>
        <p className="mt-5 text-center text-[11px] text-muted-foreground">Sécurité et confidentialité · ElooGo</p>
      </section>
    </main>
  );
}

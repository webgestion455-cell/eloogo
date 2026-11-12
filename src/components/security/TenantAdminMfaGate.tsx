import { useEffect, useState, type ReactNode, type FormEvent } from "react";
import { ShieldCheck, Mail, ArrowRight, RefreshCw, LockKeyhole, CheckCircle2, AlertCircle } from "lucide-react";
import { Logo } from "@/components/Logo";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getTenantAdminMfaStatus, startTenantAdminMfa, verifyTenantAdminMfa } from "@/lib/tenant-admin-mfa.functions";

type GateState = "checking" | "sending" | "challenge" | "verified" | "error";

export function TenantAdminMfaGate({ slug, children }: { slug: string; children: ReactNode }) {
  const [state, setState] = useState<GateState>("checking");
  const [code, setCode] = useState("");
  const [emailHint, setEmailHint] = useState("");
  const [message, setMessage] = useState("Vérification de votre accès…");
  const [busy, setBusy] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  async function token() {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.access_token) throw new Error("session_expired");
    return data.session.access_token;
  }

  async function sendCode() {
    setState("sending");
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
      setMessage("Un code de sécurité a été envoyé à l’adresse e-mail de votre compte.");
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

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (code.length !== 6 || busy) return;
    setBusy(true);
    try {
      const accessToken = await token();
      const result = await verifyTenantAdminMfa({ data: { accessToken, slug, code } });
      if (!result.ok) {
        setCode("");
        toast.error(result.reason === "too_many" ? "Trop de tentatives. Demandez un nouveau code." : "Code incorrect ou expiré.");
        if (result.reason === "too_many" || result.reason === "expired") setState("error");
        return;
      }
      setState("verified");
      toast.success("Vérification de sécurité confirmée.");
    } catch {
      toast.error("La vérification n’a pas abouti. Réessayez.");
    } finally {
      setBusy(false);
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
      <section key={state === "challenge" ? "challenge" : state === "error" ? "error" : "loading"}
        className="w-full max-w-[min(100%,460px)] animate-in fade-in slide-in-from-bottom-3 duration-500">
        <div className="mb-6 flex justify-center"><Logo /></div>
        <div className="overflow-hidden rounded-[1.75rem] border border-border/70 bg-card/95 shadow-[0_24px_80px_-32px_hsl(var(--foreground)/.22)] backdrop-blur-xl">
          <div className="h-1 w-full bg-gradient-to-r from-primary via-pink to-primary/50" />
          <div className="p-6 sm:p-9">
            <div className="mb-7 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/15 sm:h-16 sm:w-16">
              {isLoading ? <LockKeyhole className="h-7 w-7 animate-pulse sm:h-8 sm:w-8" /> : state === "challenge" ? <ShieldCheck className="h-7 w-7 sm:h-8 sm:w-8" /> : <AlertCircle className="h-7 w-7 text-destructive sm:h-8 sm:w-8" />}
            </div>
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-[.18em] text-primary">Protection du compte</p>
              <h1 className="text-[1.65rem] font-bold leading-tight tracking-tight text-foreground sm:text-3xl">Vérification en deux étapes</h1>
              <p className="text-sm leading-6 text-muted-foreground sm:text-[15px]">
                Confirmez votre identité pour accéder à votre espace d’administration. Cette étape protège les données de votre établissement.
              </p>
            </div>
            {isLoading ? (
              <div className="my-7 flex items-center gap-3 rounded-2xl border border-border/70 bg-muted/40 p-4" role="status" aria-live="polite">
                <span className="h-5 w-5 animate-spin rounded-full border-2 border-primary/25 border-t-primary" />
                <span className="text-sm font-medium text-muted-foreground">{message}</span>
              </div>
            ) : state === "challenge" ? (
              <form onSubmit={verify} className="mt-7 space-y-5">
                <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-primary/15 bg-primary/[.045] p-3.5 sm:p-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-card text-primary shadow-sm"><Mail className="h-5 w-5" /></span>
                  <div className="min-w-0"><p className="text-xs font-medium text-muted-foreground">Code envoyé à</p><p className="truncate text-sm font-semibold text-foreground">{emailHint || "votre adresse e-mail"}</p></div>
                  <CheckCircle2 className="ml-auto h-5 w-5 shrink-0 text-emerald-600" />
                </div>
                <label className="block space-y-2">
                  <span className="text-sm font-semibold text-foreground">Votre code de sécurité</span>
                  <Input value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000 000" className="h-14 rounded-xl border-border bg-background text-center text-2xl font-semibold tracking-[.42em] tabular-nums shadow-inner placeholder:tracking-[.35em] focus-visible:ring-2 focus-visible:ring-primary/30 sm:h-16 sm:text-3xl" autoFocus aria-label="Code de sécurité à six chiffres" />
                  <span className="block text-xs text-muted-foreground">Saisissez les 6 chiffres reçus. Le code expire après 10 minutes.</span>
                </label>
                <Button type="submit" className="group h-12 w-full rounded-xl text-sm font-semibold shadow-md shadow-primary/15 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg disabled:translate-y-0" disabled={busy || code.length !== 6}>
                  {busy ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-current/30 border-t-current" /> Vérification en cours…</> : <>Confirmer et accéder au backoffice <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" /></>}
                </Button>
                <div className="flex flex-col items-center gap-2 pt-1 text-center">
                  <button type="button" disabled={resendCooldown > 0 || busy} onClick={() => void sendCode()} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium text-primary underline-offset-4 transition-colors hover:bg-primary/5 hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline">
                    <RefreshCw className="h-3.5 w-3.5" /> {resendCooldown > 0 ? `Renvoyer un code dans ${resendCooldown}s` : "Renvoyer un code"}
                  </button>
                  <p className="text-xs text-muted-foreground">Vous ne trouvez pas l’e-mail ? Vérifiez aussi vos courriers indésirables.</p>
                </div>
              </form>
            ) : (
              <div className="mt-7 space-y-4" role="alert">
                <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm leading-6 text-destructive">{message}</div>
                <Button className="h-12 w-full rounded-xl" onClick={() => void sendCode()}><RefreshCw className="h-4 w-4" /> Réessayer</Button>
              </div>
            )}
            <div className="mt-7 border-t border-border/70 pt-5">
              <div className="flex items-start gap-2.5 text-xs leading-5 text-muted-foreground">
                <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-primary/80" />
                <p>Cette validation est liée à votre session et à cet établissement. Elle reste valable 12 heures. Aucun Google Authenticator n’est nécessaire.</p>
              </div>
            </div>
          </div>
        </div>
        <p className="mt-5 text-center text-[11px] text-muted-foreground">Sécurité et confidentialité · ElooGo</p>
      </section>
    </main>
  );
}

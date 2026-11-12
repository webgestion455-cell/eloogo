import { useEffect, useState, type ReactNode, type FormEvent } from "react";
import { ShieldCheck, Mail } from "lucide-react";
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
  return (
    <div className="flex min-h-[75dvh] items-center justify-center p-4">
      <div className="w-full max-w-md space-y-5 rounded-3xl border bg-card p-6 shadow-deep sm:p-8">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary"><ShieldCheck className="h-7 w-7" /></span>
        <div>
          <h1 className="text-2xl font-semibold">Vérification en deux étapes</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Pour protéger les données de l’établissement, confirmez votre connexion avec le code envoyé par e-mail. Aucun Google Authenticator n’est nécessaire.
          </p>
        </div>
        {state === "checking" || state === "sending" ? (
          <p className="text-sm text-muted-foreground">{message}</p>
        ) : state === "challenge" ? (
          <form onSubmit={verify} className="space-y-4">
            <div className="flex items-center gap-2 rounded-xl bg-muted/60 p-3 text-sm"><Mail className="h-4 w-4 shrink-0" /><span>{emailHint ? `Code envoyé à ${emailHint}` : message}</span></div>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Code à 6 chiffres</span>
              <Input value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" className="h-12 text-center text-2xl tracking-[0.45em]" autoFocus />
            </label>
            <Button type="submit" className="w-full" disabled={busy || code.length !== 6}>{busy ? "Vérification…" : "Confirmer et accéder au backoffice"}</Button>
            <button type="button" onClick={() => void sendCode()} className="w-full text-sm text-muted-foreground underline">Renvoyer un code</button>
          </form>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-destructive">{message}</p>
            <Button className="w-full" onClick={() => void sendCode()}>Réessayer</Button>
          </div>
        )}
        <p className="text-xs leading-5 text-muted-foreground">Cette validation est liée à votre session et à cet établissement. Elle expire automatiquement après 12 heures.</p>
      </div>
    </div>
  );
}

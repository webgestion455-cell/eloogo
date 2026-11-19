import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { db } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { OtpPanel } from "@/components/auth/OtpPanel";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function deviceLabel(ua: string) {
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Appareil";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Navigateur";
  return `${br} sur ${os}`;
}

function sessionIdOf(token: string): string | null {
  try { return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).session_id ?? null; } catch { return null; }
}

/** Records the current device so the user can review and revoke sessions in "Mon compte". */
export async function registerDevice() {
  const { data } = await supabase.auth.getSession();
  const s = data.session;
  if (!s) return;
  const sid = sessionIdOf(s.access_token);
  await db.from("user_devices").upsert({ user_id: s.user.id, session_id: sid, label: deviceLabel(navigator.userAgent), user_agent: navigator.userAgent.slice(0, 300), last_seen_at: new Date().toISOString() }, { onConflict: "user_id,session_id" });
}
export { sessionIdOf };

/** Requires the 6-digit authenticator code when the account has two-step sign-in enabled. */
export function MfaGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"checking" | "ok" | "challenge" | "enrolling" | "error" | "success">("checking");
  const [enrollment, setEnrollment] = useState<{ factorId: string; qrCode: string; secret: string } | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [challengeError, setChallengeError] = useState("");

  async function prepare() {
    setState("checking");
    setErrorMessage("");
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) { setState("ok"); return; }
      const [{ data: role, error: roleError }, { data: security, error: securityError }, { data: compliance, error: complianceError }] = await Promise.all([
        db.from("user_roles").select("id").eq("user_id", authData.user.id).eq("role", "admin").limit(1).maybeSingle(),
        db.rpc("claim_platform_staff_permission", { p_permission: "security.manage" }),
        db.rpc("claim_platform_staff_permission", { p_permission: "compliance.manage" }),
      ]);
      if (roleError) throw roleError;
      if (securityError) throw securityError;
      if (complianceError) throw complianceError;
      const requiresMfa = Boolean(role || security || compliance);
      if (!requiresMfa) { setState("ok"); return; }
      const [{ data: assurance, error: assuranceError }, { data: factors, error: factorsError }] = await Promise.all([
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(), supabase.auth.mfa.listFactors(),
      ]);
      if (assuranceError) throw assuranceError;
      if (factorsError) throw factorsError;
      const verified = factors?.totp?.find((factor) => factor.status === "verified");
      if (verified) {
        setEnrollment(null);
        const need = assurance?.nextLevel === "aal2" && assurance.currentLevel !== "aal2";
        setState(need ? "challenge" : "ok");
        if (!need) registerDevice().catch(() => undefined);
        return;
      }
      for (const pending of (factors?.totp ?? []).filter((factor) => factor.status !== "verified")) {
        await supabase.auth.mfa.unenroll({ factorId: pending.id }).catch(() => undefined);
      }
      const { data: enrolled, error: enrollError } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "ElooGo — accès sécurisé" });
      if (enrollError || !enrolled?.totp?.qr_code || !enrolled.totp.secret) throw enrollError ?? new Error("totp_enrollment_unavailable");
      setEnrollment({ factorId: enrolled.id, qrCode: enrolled.totp.qr_code, secret: enrolled.totp.secret });
      setState("enrolling");
    } catch (error) {
      console.error("[platform mfa]", error);
      setErrorMessage("Impossible de préparer la vérification sécurisée. Réessayez.");
      setState("error");
    }
  }
  useEffect(() => { void prepare(); }, []);

  async function verifyCode(value: string) {
    setBusy(true);
    let factorId = enrollment?.factorId;
    if (!factorId) {
      const { data: f } = await supabase.auth.mfa.listFactors();
      factorId = f?.totp.find((x) => x.status === "verified")?.id;
    }
    if (!factorId) { setBusy(false); setState("error"); setErrorMessage("Aucun facteur d’authentification vérifié n’est disponible."); return; }
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: value.trim() });
    setBusy(false);
    if (error) { setCode(""); setChallengeError("Code incorrect ou expiré. Vérifiez votre application et réessayez."); return; }
    setEnrollment(null);
    setState("success");
    window.setTimeout(() => setState("ok"), 1100);
    registerDevice().catch(() => undefined);
    toast.success("Authentification renforcée activée.");
  }

  if (state === "checking") return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Vérification de la sécurité…</div>;
  if (state === "error") return (
    <div className="grid min-h-[100svh] md:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-hero p-10 text-primary-foreground md:flex md:flex-col md:justify-between dark:text-foreground"><div className="pointer-events-none absolute inset-0 bg-pink-glow opacity-60" /><div className="relative"><span className="text-xl font-bold">ElooGo</span></div><div className="relative"><p className="text-4xl font-semibold">Protection<br /><span className="text-pink-gradient">de votre compte.</span></p></div><p className="relative text-xs opacity-60">© ElooGo</p></div>
      <div className="flex min-h-[100svh] items-center justify-center px-5 py-8"><div className="w-full max-w-sm text-center"><ShieldCheck className="mx-auto h-12 w-12 text-destructive" /><h1 className="mt-4 text-2xl font-semibold">Vérification de sécurité indisponible</h1><p className="mt-3 text-sm leading-6 text-muted-foreground">{errorMessage}</p><Button className="mt-6 w-full" onClick={() => void prepare()}>Réessayer</Button><button type="button" onClick={() => supabase.auth.signOut().then(() => (window.location.href = "/superadmin-login"))} className="mt-4 w-full text-sm text-muted-foreground">Se déconnecter</button></div></div>
    </div>
  );
  if (state === "enrolling" && enrollment) return (
    <div className="grid min-h-[100svh] md:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-hero p-10 text-primary-foreground md:flex md:flex-col md:justify-between dark:text-foreground"><div className="pointer-events-none absolute inset-0 bg-pink-glow opacity-60" /><div className="relative"><span className="text-xl font-bold">ElooGo</span></div><div className="relative"><p className="text-4xl font-semibold">Sécurisez<br /><span className="text-pink-gradient">votre accès.</span></p><p className="mt-5 text-sm leading-6 opacity-80">Configurez votre méthode de vérification renforcée pour protéger les opérations sensibles.</p></div><p className="relative text-xs opacity-60">© ElooGo</p></div>
      <div className="flex min-h-[100svh] items-center justify-center px-5 py-8"><form onSubmit={(e) => { e.preventDefault(); void verifyCode(code); }} className="w-full max-w-sm space-y-5">
        <div className="grid h-14 w-14 place-items-center rounded-2xl bg-pink text-pink-foreground"><ShieldCheck className="h-7 w-7" /></div>
        <div><h1 className="text-2xl font-semibold">Protégez votre compte ElooGo</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">L’authentification à deux facteurs est obligatoire. Scannez ce QR code avec Google Authenticator ou une application TOTP compatible.</p></div>
        <div className="flex justify-center rounded-xl bg-white p-4"><img src={enrollment.qrCode} alt="QR code de configuration de l’authentification" className="h-48 w-48" /></div>
        <div className="space-y-1.5"><Label>Clé de configuration manuelle</Label><code className="block select-all break-all rounded-lg bg-muted p-3 text-center text-sm tracking-wider">{enrollment.secret}</code></div>
        <div className="space-y-1.5"><Label htmlFor="mfa-setup-code">Code à 6 chiffres</Label><Input id="mfa-setup-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" value={code} onChange={(e) => setCode(e.target.value.replace(/\\D/g, "").slice(0, 6))} className="text-center text-2xl tracking-[0.5em]" autoFocus /></div>
        <Button className="w-full" disabled={busy || code.length !== 6}>{busy ? "Activation…" : "Activer et sécuriser mon accès"}</Button>
        <p className="text-center text-xs text-muted-foreground">Conservez votre clé dans un endroit sûr et ne la partagez jamais.</p>
        <button type="button" onClick={() => supabase.auth.signOut().then(() => (window.location.href = "/superadmin-login"))} className="w-full text-center text-sm text-muted-foreground">Se déconnecter</button>
      </form></div>
    </div>
  );
  if (state === "challenge" || state === "success") return (
    <div className="grid min-h-[100svh] md:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-hero p-10 text-primary-foreground md:flex md:flex-col md:justify-between dark:text-foreground">
        <div className="pointer-events-none absolute inset-0 bg-pink-glow opacity-60" />
        <div className="relative"><span className="text-xl font-bold tracking-tight">ElooGo</span></div>
        <div className="relative"><p className="text-4xl font-semibold leading-tight tracking-tight">Votre sécurité<br /><span className="text-pink-gradient">est notre priorité.</span></p><p className="mt-5 max-w-sm text-sm leading-6 opacity-80">Une vérification supplémentaire protège les accès sensibles à votre espace d’administration.</p></div>
        <p className="relative text-xs opacity-60">© ElooGo</p>
      </div>
      <div className="flex min-h-[100svh] items-center justify-center px-5 py-8 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-7 flex justify-center"><span className="md:hidden"><span className="text-xl font-bold tracking-tight">ElooGo</span></span></div>
          <div className="mb-5 text-center"><div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-pink text-pink-foreground"><ShieldCheck className="h-7 w-7" /></div><h1 className="mt-4 text-2xl font-semibold tracking-tight text-foreground">Vérification en deux étapes</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">Confirmez votre identité pour accéder à l’administration ElooGo.</p></div>
          <OtpPanel
            email="Google Authenticator"
            digits={6}
            description="Ouvrez votre application d’authentification et saisissez le code temporaire à 6 chiffres."
            expiryText="Le code change régulièrement. Utilisez le code actuellement affiché dans votre application."
            state={state === "success" ? "success" : busy ? "checking" : challengeError ? "error" : "idle"}
            msg={challengeError}
            successTitle="Vérification réussie"
            successDescription="Ouverture de votre espace sécurisé…"
            onComplete={(value) => { setChallengeError(""); void verifyCode(value); }}
            onInput={() => setChallengeError("")}
            onResend={() => undefined}
            onBack={() => undefined}
            showBack={false}
            showResend={false}
          />
          <button type="button" onClick={() => supabase.auth.signOut().then(() => (window.location.href = "/superadmin-login"))} className="mt-5 w-full text-center text-sm text-muted-foreground transition hover:text-foreground">Se déconnecter</button>
        </div>
      </div>
    </div>
  );
  return <>{children}</>;
}

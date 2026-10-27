import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { db } from "@/lib/db";
import { Button } from "@/components/ui/button";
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
  const [state, setState] = useState<"checking" | "ok" | "challenge">("checking");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => {
      const need = data?.nextLevel === "aal2" && data.currentLevel !== "aal2";
      setState(need ? "challenge" : "ok");
      if (!need) registerDevice().catch(() => undefined);
    });
  }, []);

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { data: f } = await supabase.auth.mfa.listFactors();
    const factor = f?.totp.find((x) => x.status === "verified");
    if (!factor) { setBusy(false); return setState("ok"); }
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.trim() });
    setBusy(false);
    if (error) return toast.error("Code incorrect ou expiré.");
    setState("ok");
    registerDevice().catch(() => undefined);
  }

  if (state === "checking") return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Vérification de la sécurité…</div>;
  if (state === "challenge") return (
    <div className="flex min-h-screen items-center justify-center p-5">
      <form onSubmit={verify} className="w-full max-w-sm space-y-5 rounded-3xl border bg-card p-8 shadow-deep">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-pink text-pink-foreground"><ShieldCheck className="h-7 w-7 svg-pop" /></span>
        <div><h1 className="text-2xl font-semibold">Connexion en deux étapes</h1><p className="mt-1 text-sm text-muted-foreground">Ouvrez votre application d'authentification et saisissez le code à 6 chiffres.</p></div>
        <div className="space-y-1.5"><Label htmlFor="mfa">Code de vérification</Label>
          <Input id="mfa" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="text-center text-2xl tracking-[0.5em]" autoFocus /></div>
        <Button className="w-full rounded-full" disabled={busy || code.length !== 6}>{busy ? "Vérification…" : "Valider"}</Button>
        <button type="button" onClick={() => supabase.auth.signOut().then(() => (window.location.href = "/auth"))} className="w-full text-center text-sm text-muted-foreground">Se déconnecter</button>
      </form>
    </div>
  );
  return <>{children}</>;
}

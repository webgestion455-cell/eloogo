import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { StatusAnim } from "@/components/motion/Anim";

type State = "idle" | "checking" | "error" | "success";

/** Configurable four- or six-digit ElooGo code entry with auto-advance, paste support and animated feedback. */
export function OtpPanel({ email, state, msg, onComplete, onResend, onBack, showBack = true, digits = 4, title, description, successTitle = "Compte vérifié", successDescription = "Préparation de votre espace…", expiryText, onInput, showResend = true }: { email: string; state: State; msg?: string; onComplete: (code: string) => void; onResend: () => void; onBack: () => void; showBack?: boolean; digits?: 4 | 6; title?: string; description?: string; successTitle?: string; successDescription?: string; expiryText?: string; onInput?: () => void; showResend?: boolean }) {
  const [d, setD] = useState(Array.from({ length: digits }, () => ""));
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const [cool, setCool] = useState(30);
  useEffect(() => { refs.current[0]?.focus(); }, []);
  useEffect(() => { if (state === "error") { setD(Array.from({ length: digits }, () => "")); setTimeout(() => refs.current[0]?.focus(), 50); } }, [state]);
  useEffect(() => { if (cool <= 0) return; const t = setTimeout(() => setCool(cool - 1), 1000); return () => clearTimeout(t); }, [cool]);

  function put(i: number, value: string) {
    onInput?.();
    const entered = value.replace(/\\D/g, "");
    if (!entered) { const nextDigits = [...d]; nextDigits[i] = ""; setD(nextDigits); return; }
    const nextDigits = [...d];
    for (let k = 0; k < entered.length && i + k < digits; k++) nextDigits[i + k] = entered[k]!;
    setD(nextDigits);
    const next = Math.min(i + entered.length, digits - 1);
    refs.current[next]?.focus();
    if (nextDigits.length === digits && nextDigits.every(Boolean)) onComplete(nextDigits.join(""));
  }

  if (state === "success") return (
    <div className="mt-6 animate-rise text-center">
      <StatusAnim status="success" className="mx-auto h-32 w-32" />
      <p className="mt-4 text-xl font-semibold text-foreground">{successTitle}</p>
      <p className="mt-1 text-sm text-muted-foreground">{successDescription}</p>
      <div className="mx-auto mt-5 h-1 w-48 overflow-hidden rounded-full bg-muted"><div className="h-full animate-[otpbar_1.4s_ease-out_forwards] rounded-full bg-pink" /></div>
      <style>{`@keyframes otpbar{from{width:0}to{width:100%}}`}</style>
    </div>
  );

  return (
    <div className="mt-6 animate-rise rounded-2xl border border-border/70 bg-card p-5 text-center shadow-[0_18px_50px_-28px_hsl(var(--foreground)/.28)] sm:p-6">
      {title && <p className="mb-2 text-lg font-semibold tracking-tight text-foreground">{title}</p>}
      <p className="text-sm text-muted-foreground">{description ?? `Nous avons envoyé un code à ${digits} chiffres à`}</p>
      <p className="mt-1 break-all font-semibold text-foreground">{email}</p>
      <div className={`mt-6 flex justify-center gap-3 ${state === "error" ? "animate-[otpshake_.45s]" : ""}`}>
        {d.map((v, i) => (
          <input key={i} ref={(el) => { refs.current[i] = el; }} aria-label={`Chiffre ${i + 1}`} inputMode="numeric" autoComplete={i === 0 ? "one-time-code" : "off"} maxLength={i === 0 ? digits : 1} value={v} disabled={state === "checking"}
            onChange={(e) => put(i, e.target.value)}
            onKeyDown={(e) => { if (e.key === "Backspace" && !d[i] && i > 0) refs.current[i - 1]?.focus(); }}
            className={`h-14 w-12 rounded-xl sm:h-16 sm:w-14 border-2 bg-background text-center text-3xl font-semibold text-foreground outline-none transition focus:border-pink focus:ring-4 focus:ring-pink/20 ${state === "error" ? "border-destructive" : v ? "border-foreground" : "border-border"}`} />
        ))}
      </div>
      <style>{`@keyframes otpshake{0%,100%{transform:translateX(0)}20%,60%{transform:translateX(-8px)}40%,80%{transform:translateX(8px)}}`}</style>
      <p className={`mt-4 min-h-5 text-sm ${state === "error" ? "text-destructive" : "text-muted-foreground"}`}>
        {state === "checking" ? "Vérification…" : state === "error" ? msg : (expiryText ?? "Le code expire dans 10 minutes.")}
      </p>
      <div className="mt-4 flex flex-col gap-1">
        {showResend && <Button variant="ghost" size="sm" disabled={cool > 0} onClick={() => { setCool(30); onResend(); }}>{cool > 0 ? `Renvoyer le code (${cool} s)` : "Renvoyer le code"}</Button>}
        {showBack && <Button variant="link" size="sm" onClick={onBack}>Modifier l'adresse email</Button>}
      </div>
    </div>
  );
}

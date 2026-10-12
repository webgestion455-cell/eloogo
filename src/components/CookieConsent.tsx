import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";

const KEY = "eg-consent-v1";
type Consent = { necessary: true; analytics: boolean; marketing: boolean; at: string };

export function getConsent(): Consent | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; }
}
/** Re-open the banner from anywhere (e.g. footer link "Gérer les cookies"). */
export const openCookieSettings = () => window.dispatchEvent(new Event("eg-cookies"));

function CookieMark() {
  return (
    <svg viewBox="0 0 64 64" className="h-12 w-12 shrink-0" aria-hidden>
      <g className="ck-spin" style={{ transformOrigin: "32px 32px" }}>
        <path d="M32 6a26 26 0 1 0 26 26 8 8 0 0 1-9-8 8 8 0 0 1-8-9 8 8 0 0 1-9-9z" fill="currentColor" opacity=".12" stroke="currentColor" strokeWidth="2" />
        <circle cx="24" cy="26" r="3" fill="var(--color-pink)" className="ck-dot" />
        <circle cx="36" cy="40" r="3.5" fill="var(--color-pink)" className="ck-dot" style={{ animationDelay: ".3s" }} />
        <circle cx="22" cy="42" r="2.2" fill="currentColor" className="ck-dot" style={{ animationDelay: ".6s" }} />
        <circle cx="42" cy="28" r="2" fill="currentColor" className="ck-dot" style={{ animationDelay: ".9s" }} />
      </g>
    </svg>
  );
}

export function CookieConsent() {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const [pref, setPref] = useState({ analytics: false, marketing: false });
  useEffect(() => {
    const c = getConsent();
    if (!c) { const t = setTimeout(() => setOpen(true), 900); return () => clearTimeout(t); }
    setPref({ analytics: c.analytics, marketing: c.marketing });
    const reopen = () => { setOpen(true); setCustom(true); };
    window.addEventListener("eg-cookies", reopen);
    return () => window.removeEventListener("eg-cookies", reopen);
  }, []);
  useEffect(() => {
    const reopen = () => { setOpen(true); setCustom(true); };
    window.addEventListener("eg-cookies", reopen);
    return () => window.removeEventListener("eg-cookies", reopen);
  }, []);
  function save(p: { analytics: boolean; marketing: boolean }) {
    const c: Consent = { necessary: true, ...p, at: new Date().toISOString() };
    localStorage.setItem(KEY, JSON.stringify(c));
    window.dispatchEvent(new CustomEvent("eg-consent", { detail: c }));
    setPref(p); setOpen(false); setCustom(false);
  }
  if (!open) return null;
  const rows = [
    { k: "necessary", t: "Essentiels", d: "Connexion, sécurité, panier, thème et langue. Toujours actifs, indispensables au service.", locked: true },
    { k: "analytics", t: "Mesure d'audience", d: "Statistiques anonymes pour améliorer les pages et la vitesse." },
    { k: "marketing", t: "Marketing", d: "Mesure des campagnes et contenus personnalisés." },
  ] as const;
  return (
    <div role="dialog" aria-modal="false" aria-labelledby="ck-title" className="fixed inset-x-3 bottom-20 z-[60] mx-auto max-w-xl md:inset-x-auto md:bottom-6 md:left-6 md:mx-0">
      <div className="ck-in rounded-3xl border bg-card/95 p-5 text-card-foreground shadow-deep backdrop-blur-xl sm:p-6">
        <div className="flex gap-4">
          <CookieMark />
          <div className="min-w-0">
            <p id="ck-title" className="font-semibold">Votre vie privée, vos choix</p>
            <p className="mt-1 text-sm text-muted-foreground">Nous utilisons des cookies essentiels au fonctionnement du service et, avec votre accord, des cookies de mesure et de marketing. Modifiable à tout moment. <Link to="/privacy" className="underline underline-offset-2 hover:text-foreground">Politique de confidentialité</Link></p>
          </div>
        </div>
        {custom && (
          <div className="mt-4 space-y-2">
            {rows.map((r) => (
              <div key={r.k} className="flex items-start gap-3 rounded-2xl border p-3">
                <div className="min-w-0 flex-1"><p className="text-sm font-medium">{r.t}</p><p className="text-xs text-muted-foreground">{r.d}</p></div>
                {"locked" in r ? <span className="text-xs font-medium text-success">Toujours actif</span>
                  : <Switch aria-label={r.t} checked={pref[r.k]} onCheckedChange={(v) => setPref({ ...pref, [r.k]: v })} />}
              </div>
            ))}
          </div>
        )}
        <div className="mt-5 grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          {custom
            ? <Button className="col-span-2 rounded-full" onClick={() => save(pref)}>Enregistrer mes choix</Button>
            : <Button variant="ghost" className="col-span-2 rounded-full sm:col-span-1" onClick={() => setCustom(true)}>Personnaliser</Button>}
          <Button variant="outline" className="rounded-full" onClick={() => save({ analytics: false, marketing: false })}>Tout refuser</Button>
          <Button className="rounded-full" onClick={() => save({ analytics: true, marketing: true })}>Tout accepter</Button>
        </div>
      </div>
    </div>
  );
}

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Loader2 } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/Logo";
import { SECTORS } from "@/modules/registry";
import { TEMPLATES, templatesFor, defaultSiteContent } from "@/modules/sites/templates";
import { CountrySelect, PhoneInput, AddressAutocomplete } from "@/components/forms/SmartFields";
import { findCountry } from "@/lib/countries";
import restaurantHero from "@/assets/restaurant-hero.jpg";

export const Route = createFileRoute("/_authenticated/onboarding")({
  head: () => ({ meta: [{ title: "Créer votre espace — Vitrelo" }, { name: "description", content: "Assistant de création de votre espace." }, { property: "og:title", content: "Créer votre espace — Vitrelo" }, { property: "og:description", content: "Assistant de création." }] }),
  component: Wizard,
});

const PLANS = [
  { code: "essentiel", name: "Essentiel", price: "Gratuit", text: "Site, commandes, 2 utilisateurs" },
  { code: "pro", name: "Pro", price: "19 €/mois", text: "Livraison suivie, domaine perso, 10 utilisateurs" },
  { code: "business", name: "Business", price: "49 €/mois", text: "Sans mention Vitrelo, 50 utilisateurs" },
];
const CURRENCIES = ["XOF", "XAF", "EUR", "USD", "GBP", "CAD", "CHF", "MAD", "NGN", "GHS", "KES", "ZAR", "GNF", "CDF", "DZD", "TND", "EGP", "RWF", "MGA", "MUR", "MXN", "BRL", "HTG", "AED", "SAR", "TRY", "INR", "CNY", "JPY", "AUD"];
const STEPS = ["Secteur", "Abonnement", "Entreprise", "Style", "Récapitulatif"];
const BUILD = ["Création de votre espace…", "Configuration de votre site…", "Configuration du dashboard…", "Configuration de votre adresse…", "Finalisation…"];

function slugify(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
}

function Wizard() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ sector: "restaurant", plan: "essentiel", name: "", slug: "", phone: "", email: "", address: "", city: "", country: "BJ", phoneCountry: "BJ", template: "bistro", primary: "#111111", currency: "XOF", locale: "fr", heroImage: "default" });
  const [slugOk, setSlugOk] = useState<boolean | null>(null);
  const [building, setBuilding] = useState(-1);
  const [done, setDone] = useState<string | null>(null);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    if (f.slug.length < 3) return setSlugOk(null);
    const t = setTimeout(async () => {
      const { data } = await db.rpc("slug_available", { p_slug: f.slug });
      setSlugOk(Boolean(data));
    }, 350);
    return () => clearTimeout(t);
  }, [f.slug]);

  const canNext = [
    true,
    true,
    f.name.trim().length >= 2 && f.slug.length >= 3 && slugOk === true && f.phone.replace(/\D/g, "").length >= 6,
    true,
    true,
  ][step];

  async function create() {
    setBuilding(0);
    const timer = setInterval(() => setBuilding((b) => Math.min(b + 1, BUILD.length - 1)), 700);
    const content = defaultSiteContent(f.sector, { name: f.name, template: f.template, city: f.city, phone: `+${findCountry(f.phoneCountry).dial} ${f.phone.trim()}`, email: f.email, address: f.address, heroImage: f.heroImage === "default" ? (f.sector === "restaurant" ? restaurantHero : undefined) : f.heroImage || undefined });
    content.theme.primary = f.primary;
    const { data, error } = await db.rpc("create_tenant", {
      p_name: f.name.trim(), p_slug: f.slug, p_sector: f.sector, p_plan: f.plan, p_currency: f.currency, p_locale: f.locale,
      p_phone: `+${findCountry(f.phoneCountry).dial} ${f.phone.trim()}`, p_email: f.email, p_address: f.address, p_city: f.city, p_country: findCountry(f.country).name, p_template: f.template, p_site: content,
    });
    await new Promise((r) => setTimeout(r, 3600));
    clearInterval(timer);
    if (error) {
      setBuilding(-1);
      toast.error(friendlyError(error));
      return;
    }
    setDone((data as { slug: string }).slug);
  }

  if (building >= 0) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-hero p-6 text-primary-foreground">
        <div className="w-full max-w-md text-center">
          {done ? (
            <div className="animate-rise">
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-brass text-brass-foreground"><Check className="h-8 w-8" /></div>
              <h1 className="mt-6 text-4xl font-semibold">Votre espace est prêt.</h1>
              <p className="mt-3 text-primary-foreground/80">Adresse publique : /s/{done}</p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <Button variant="secondary" onClick={() => navigate({ to: "/app/$slug", params: { slug: done } })}>Ouvrir mon dashboard</Button>
                <Button variant="outline" className="border-primary-foreground/40 bg-transparent text-primary-foreground hover:bg-primary-foreground/10" onClick={() => window.open(`/s/${done}`, "_blank")}>Voir le site</Button>
              </div>
            </div>
          ) : (
            <ul className="space-y-4 text-left">
              {BUILD.map((b, i) => (
                <li key={b} className={`flex items-center gap-3 text-lg transition-opacity ${i <= building ? "opacity-100" : "opacity-30"}`}>
                  {i < building ? <Check className="h-5 w-5 text-brass" /> : i === building ? <Loader2 className="h-5 w-5 animate-spin" /> : <span className="h-5 w-5" />}
                  {b}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto min-h-screen max-w-3xl px-5 py-8">
      <Logo />
      <ol className="mt-8 flex gap-2 overflow-x-auto text-xs">
        {STEPS.map((s, i) => (
          <li key={s} className={`shrink-0 rounded-full px-3 py-1 font-medium ${i === step ? "bg-primary text-primary-foreground" : i < step ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground"}`}>{i + 1}. {s}</li>
        ))}
      </ol>

      <div className="mt-8 rounded-2xl border bg-card p-6 shadow-soft">
        {step === 0 && (
          <>
            <h1 className="text-2xl font-semibold text-foreground">Quel est votre domaine d'activité ?</h1>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {SECTORS.map((s) => (
                <button key={s.id} disabled={!s.available} onClick={() => { const t = templatesFor(s.id)[0]!; setF((p) => ({ ...p, sector: s.id, template: t.id, primary: t.theme.primary })); }} className={`rounded-xl border p-4 text-left transition ${f.sector === s.id ? "border-primary ring-2 ring-primary/30" : ""} ${!s.available ? "cursor-not-allowed opacity-50" : "hover:border-primary"}`}>
                  <p className="font-semibold text-foreground">{s.name} {!s.available && <span className="text-xs font-normal text-muted-foreground">· bientôt</span>}</p>
                  <p className="text-sm text-muted-foreground">{s.desc}</p>
                </button>
              ))}
            </div>
          </>
        )}
        {step === 1 && (
          <>
            <h1 className="text-2xl font-semibold text-foreground">Choisissez votre abonnement</h1>
            <p className="mt-1 text-sm text-muted-foreground">Les plans payants démarrent par 14 jours d'essai. Le paiement en ligne sera activé prochainement.</p>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              {PLANS.map((p) => (
                <button key={p.code} onClick={() => set("plan", p.code)} className={`rounded-xl border p-4 text-left ${f.plan === p.code ? "border-primary ring-2 ring-primary/30" : "hover:border-primary"}`}>
                  <p className="font-semibold text-foreground">{p.name}</p>
                  <p className="font-display text-xl text-primary">{p.price}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{p.text}</p>
                </button>
              ))}
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <h1 className="text-2xl font-semibold text-foreground">Votre entreprise</h1>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2"><Label>Nom de l'entreprise</Label><Input value={f.name} maxLength={80} onChange={(e) => { set("name", e.target.value); set("slug", slugify(e.target.value)); }} /></div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Adresse publique</Label>
                <div className="flex items-center rounded-md border bg-background pl-3 text-sm text-muted-foreground">/s/<Input className="border-0 shadow-none focus-visible:ring-0" value={f.slug} onChange={(e) => set("slug", slugify(e.target.value))} /></div>
                <p className={`text-xs ${slugOk === false ? "text-destructive" : "text-muted-foreground"}`}>{slugOk === false ? "Déjà utilisée" : slugOk ? "Disponible" : "3 caractères minimum"}</p>
              </div>
              <div className="space-y-1.5"><Label>Téléphone</Label><PhoneInput country={f.phoneCountry} onCountry={(c) => set("phoneCountry", c)} value={f.phone} onChange={(v) => set("phone", v)} /></div>
              <div className="space-y-1.5"><Label>Email de contact</Label><Input type="email" autoComplete="email" placeholder="contact@entreprise.com" value={f.email} onChange={(e) => set("email", e.target.value)} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label>Pays</Label><CountrySelect value={f.country} onChange={(c) => setF((p) => ({ ...p, country: c, phoneCountry: c, currency: findCountry(c).currency }))} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label>Adresse</Label><AddressAutocomplete value={f.address} country={f.country} onChange={(v) => set("address", v)} onPick={(p) => setF((x) => ({ ...x, address: p.address, city: p.city || x.city }))} /></div>
              <div className="space-y-1.5"><Label>Ville</Label><Input autoComplete="address-level2" value={f.city} onChange={(e) => set("city", e.target.value)} /></div>
              
            </div>
          </>
        )}
        {step === 3 && (
          <>
            <h1 className="text-2xl font-semibold text-foreground">Style de votre site</h1>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              {templatesFor(f.sector).map((t) => (
                <button key={t.id} onClick={() => { set("template", t.id); set("primary", t.theme.primary); }} className={`overflow-hidden rounded-xl border text-left ${f.template === t.id ? "border-primary ring-2 ring-primary/30" : ""}`}>
                  <div className="h-16" style={{ background: `linear-gradient(135deg, ${t.theme.primary}, ${t.theme.accent})` }} />
                  <div className="p-3"><p className="font-semibold text-foreground">{t.name}</p><p className="text-xs text-muted-foreground">{t.desc}</p></div>
                </button>
              ))}
            </div>
            <div className="mt-6 grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5"><Label>Couleur principale</Label><Input type="color" value={f.primary} onChange={(e) => set("primary", e.target.value)} className="h-10 p-1" /></div>
              <div className="space-y-1.5"><Label>Devise</Label>
                <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={f.currency} onChange={(e) => set("currency", e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
              </div>
              <div className="space-y-1.5"><Label>Langue</Label>
                <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={f.locale} onChange={(e) => set("locale", e.target.value)}><option value="fr">Français</option><option value="en" disabled>English (bientôt)</option></select>
              </div>
              <div className="space-y-1.5 sm:col-span-3"><Label>Image principale</Label>
                <div className="flex flex-wrap items-center gap-3">
                  <button onClick={() => set("heroImage", "default")} className={`overflow-hidden rounded-lg border ${f.heroImage === "default" ? "ring-2 ring-primary" : ""}`}>{f.sector === "restaurant" ? <img src={restaurantHero} alt="Image par défaut" className="h-16 w-28 object-cover" /> : <span className="grid h-16 w-28 place-items-center text-xs" style={{ background: f.primary, color: "#fff" }}>Couleur unie</span>}</button>
                  <Input placeholder="ou collez l'URL d'une image" className="max-w-xs" value={f.heroImage === "default" ? "" : f.heroImage} onChange={(e) => set("heroImage", e.target.value || "default")} />
                </div>
              </div>
            </div>
          </>
        )}
        {step === 4 && (
          <>
            <h1 className="text-2xl font-semibold text-foreground">Tout est prêt</h1>
            <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-2">
              {[["Secteur", SECTORS.find((s) => s.id === f.sector)?.name], ["Plan", PLANS.find((p) => p.code === f.plan)?.name], ["Entreprise", f.name], ["Téléphone", `+${findCountry(f.phoneCountry).dial} ${f.phone}`], ["Pays", findCountry(f.country).name], ["Adresse", `/s/${f.slug}`], ["Modèle", TEMPLATES.find((t) => t.id === f.template)?.name], ["Devise", f.currency]].map(([k, v]) => (
                <div key={k} className="rounded-lg bg-muted p-3"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium text-foreground">{v}</dd></div>
              ))}
            </dl>
          </>
        )}
        <div className="mt-8 flex justify-between gap-3">
          <Button variant="ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>Retour</Button>
          {step < 4 ? <Button disabled={!canNext} onClick={() => setStep(step + 1)}>Continuer</Button> : <Button onClick={create}>Créer mon espace</Button>}
        </div>
      </div>
    </div>
  );
}

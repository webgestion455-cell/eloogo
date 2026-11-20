import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Loader2, GraduationCap, Search, UtensilsCrossed, School, Stethoscope, Hotel, HardHat, ShoppingBag, Shirt, MessageCircle, Briefcase, Sparkles, ArrowRight, type LucideIcon } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/Logo";
import { SECTORS } from "@/modules/registry";
import { SOON_SECTORS } from "@/components/marketing/content";
import { TEMPLATES, templatesFor, defaultSiteContent } from "@/modules/sites/templates";
import { CountrySelect, PhoneInput, AddressAutocomplete } from "@/components/forms/SmartFields";
import { findCountry } from "@/lib/countries";
import { BuildScreen, BUILD_STEPS } from "@/components/onboarding/BuildScreen";
import { PLAN_MATRIX, FEATURE_LABELS, type FeatureKey } from "@/lib/plan-features";
import { usePlanPrices, useRegion, formatPrice } from "@/lib/pricing";
import restaurantHero from "@/assets/restaurant-hero.jpg";

export const Route = createFileRoute("/_authenticated/onboarding")({
  head: () => ({ meta: [{ title: "Créer votre espace — ElooGo" }, { name: "description", content: "Assistant de création de votre espace." }, { property: "og:title", content: "Créer votre espace — ElooGo" }, { property: "og:description", content: "Assistant de création." }] }),
  component: Wizard,
});

const PLANS = PLAN_MATRIX;
const CURRENCIES = ["XOF", "XAF", "EUR", "USD", "GBP", "CAD", "CHF", "MAD", "NGN", "GHS", "KES", "ZAR", "GNF", "CDF", "DZD", "TND", "EGP", "RWF", "MGA", "MUR", "MXN", "BRL", "HTG", "AED", "SAR", "TRY", "INR", "CNY", "JPY", "AUD"];
const STEPS = ["Secteur", "Abonnement", "Entreprise", "Style", "Récapitulatif"];
const SECTOR_ICONS: Record<string, LucideIcon> = { restaurant: UtensilsCrossed, school: School, clinic: Stethoscope, hotel: Hotel, construction: HardHat, commerce: ShoppingBag, fashion: Shirt, live_chat: MessageCircle };

function slugify(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
}

function Wizard() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [sectorQuery, setSectorQuery] = useState("");
  const [f, setF] = useState({
    sector: "restaurant",
    plan: "essentiel",
    name: "",
    slug: "",
    phone: "",
    email: "",
    address: "",
    city: "",
    postalCode: "",
    country: "BJ",
    phoneCountry: "BJ",
    template: "bistro",
    primary: "#111111",
    currency: "XOF",
    locale: "fr",
    heroImage: "default",
    schoolType: "private" as "private" | "public",
    schoolCycles: ["primary", "college", "lycee"] as string[],
  });
  const [slugOk, setSlugOk] = useState<boolean | null>(null);
  const [building, setBuilding] = useState(-1);
  const [done, setDone] = useState<string | null>(null);
  const [region] = useRegion();
  const { data: prices } = usePlanPrices();
  useEffect(() => { const p = localStorage.getItem("eg-plan"); if (p && PLANS.some((x) => x.code === p)) setF((v) => ({ ...v, plan: p })); }, []);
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
    Boolean(SECTORS.find((s) => s.id === f.sector && s.available)),
    true,
    f.name.trim().length >= 2 && f.slug.length >= 3 && slugOk === true && f.phone.replace(/\D/g, "").length >= 6,
    true,
    true,
  ][step];

  async function create() {
    setBuilding(0);
    const timer = setInterval(() => setBuilding((b) => Math.min(b + 1, BUILD_STEPS - 1)), 800);
    const content = defaultSiteContent(f.sector, { name: f.name, template: f.template, city: f.city, phone: `+${findCountry(f.phoneCountry).dial} ${f.phone.trim()}`, email: f.email, address: f.address, heroImage: f.heroImage === "default" ? (f.sector === "restaurant" ? restaurantHero : undefined) : f.heroImage || undefined });
    content.theme.primary = f.primary;
    if (f.sector === "school") {
      (content as any).schoolConfig = {
        type: f.schoolType,
        evaluationSystem: f.schoolType === "private" ? "trimester" : "semester",
        cycles: f.schoolCycles,
      };
    }
    const { data, error } = await db.rpc("create_tenant", {
      p_name: f.name.trim(), p_slug: f.slug, p_sector: f.sector, p_plan: f.plan, p_currency: f.currency, p_locale: f.locale,
      p_phone: `+${findCountry(f.phoneCountry).dial} ${f.phone.trim()}`, p_email: f.email, p_address: f.address, p_city: f.city, p_country: findCountry(f.country).name, p_template: f.template, p_site: content,
    });
    await new Promise((r) => setTimeout(r, 4000));
    clearInterval(timer);
    if (error) {
      setBuilding(-1);
      toast.error(friendlyError(error));
      return;
    }
    localStorage.removeItem("eg-plan");
    setDone((data as { slug: string }).slug);
  }

  if (building >= 0) {
    return <BuildScreen stage={building} done={Boolean(done)} name={f.name} slug={done} paid={f.plan !== "essentiel"}
      onDashboard={() => done && navigate({ to: "/app/$slug", params: { slug: done } })}
      onSite={() => done && window.open(`/s/${done}`, "_blank")}
      onPay={() => done && navigate({ to: "/app/$slug/billing", params: { slug: done }, search: { plan: f.plan as "pro" | "business" } })} />;
  }

  return (
    <div className="mx-auto min-h-[100dvh] w-full max-w-3xl px-3 pb-28 pt-4 sm:px-5 sm:py-8">
      <Logo />
      <ol className="mt-8 flex gap-2 overflow-x-auto text-xs">
        {STEPS.map((s, i) => (
          <li key={s} className={`shrink-0 rounded-full px-3 py-1 font-medium ${i === step ? "bg-primary text-primary-foreground" : i < step ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground"}`}>{i + 1}. {s}</li>
        ))}
      </ol>

      <div className="mt-5 sm:mt-8">
        {step === 0 && (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary"><Sparkles className="h-3.5 w-3.5" /> Personnalisez votre espace</div>
                <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Quel est votre secteur d’activité ?</h1>
                <p className="mt-1 text-sm text-muted-foreground">Choisissez l’activité qui correspond le mieux à votre entreprise.</p>
              </div>
              <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">{SECTORS.filter((s) => s.available).length} secteurs disponibles</span>
            </div>
            <div className="relative mt-5">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={sectorQuery} onChange={(e) => setSectorQuery(e.target.value)} placeholder="Rechercher un secteur d’activité…" className="h-11 rounded-xl pl-9" aria-label="Rechercher un secteur d’activité" />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3">
              {[...SECTORS, ...SOON_SECTORS].filter((s) => `${s.name} ${s.desc}`.toLocaleLowerCase("fr").includes(sectorQuery.trim().toLocaleLowerCase("fr"))).map((s) => {
                const Icon = SECTOR_ICONS[s.id] ?? Briefcase;
                const selected = f.sector === s.id;
                return (
                  <button key={s.id} type="button" disabled={!s.available} aria-pressed={selected}
                    onClick={() => { const t = templatesFor(s.id)[0]; if (!t) return; setF((p) => ({ ...p, sector: s.id, template: t.id, primary: t.theme.primary })); }}
                    className={`group relative flex min-h-[132px] flex-col rounded-xl border p-3 text-left transition-all duration-200 sm:min-h-[146px] sm:p-4 ${selected ? "border-primary bg-primary/[0.06] shadow-sm ring-2 ring-primary/25" : "border-border bg-card hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-sm"} ${!s.available ? "cursor-not-allowed opacity-55" : "cursor-pointer"}`}>
                    <span className={`mb-3 grid h-9 w-9 place-items-center rounded-xl ${selected ? "bg-primary text-primary-foreground" : "bg-muted text-foreground group-hover:bg-primary/10 group-hover:text-primary"}`}><Icon className="h-[18px] w-[18px]" /></span>
                    <span className="flex w-full items-center justify-between gap-1">
                      <span className="text-sm font-semibold leading-tight text-foreground sm:text-[15px]">{s.name}</span>
                      {selected && <Check className="h-4 w-4 shrink-0 text-primary" />}
                    </span>
                    <span className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground sm:text-xs">{s.desc}</span>
                    {!s.available && <span className="mt-2 self-start rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">Bientôt disponible</span>}
                  </button>
                );
              })}
            </div>
            {[...SECTORS, ...SOON_SECTORS].filter((s) => `${s.name} ${s.desc}`.toLocaleLowerCase("fr").includes(sectorQuery.trim().toLocaleLowerCase("fr"))).length === 0 && (
              <div className="mt-4 rounded-xl border border-dashed p-6 text-center">
                <Search className="mx-auto h-5 w-5 text-muted-foreground" />
                <p className="mt-2 text-sm font-medium text-foreground">Aucun secteur trouvé</p>
                <p className="mt-1 text-xs text-muted-foreground">Essayez un autre mot-clé.</p>
              </div>
            )}
            <p className="mt-4 text-center text-xs text-muted-foreground">Vous pourrez configurer les détails de votre entreprise à l’étape suivante.</p>
          </>
        )}
        {step === 1 && (
          <>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Choisissez votre abonnement</h1>
            <p className="mt-1 text-sm text-muted-foreground">Essentiel est gratuit à vie. Pro et Business incluent 14 jours d’essai gratuit ; aucun paiement automatique n’est déclenché à la création. Après l’essai, les fonctions payantes se désactivent jusqu’à la souscription, tandis que votre espace et vos données sont conservés.</p>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              {PLANS.map((p) => (
                <button key={p.code} onClick={() => set("plan", p.code)} className={`rounded-2xl border border-border/80 bg-card p-4 text-left shadow-sm transition-all hover:border-primary/40 hover:shadow-md ${f.plan === p.code ? "border-primary ring-2 ring-primary/25" : ""}`}>
                  <p className="font-semibold text-foreground">{p.name}</p>
                  <p className="font-display text-xl text-primary">{(() => { const pr = prices?.find((x) => x.plan_code === p.code && x.region === region); return !pr || Number(pr.monthly) === 0 ? "Gratuit" : `${formatPrice(Number(pr.monthly), pr.currency)}/mois`; })()}</p>
                  <div className={`mt-2 rounded-lg px-2.5 py-2 text-xs font-semibold ${p.code === "essentiel" ? "bg-emerald-500/10 text-emerald-700" : "bg-primary/10 text-primary"}`}>
                    {p.code === "essentiel" ? "Gratuit à vie · sans expiration" : "14 jours d’essai gratuit · sans paiement immédiat"}
                  </div>
                  {p.code !== "essentiel" && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">À la fin de l’essai : retour au plan Essentiel jusqu’à l’activation d’un abonnement payant. Aucune donnée n’est supprimée.</p>}
                  {p.code === "essentiel" && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Fonctions essentielles pour démarrer, sans date de fin d’essai.</p>}
                  <ul className="mt-3 space-y-1 text-xs text-muted-foreground"><li>{p.features.max_users} utilisateurs · {p.features.commission} % de commission</li>{(Object.keys(FEATURE_LABELS) as FeatureKey[]).filter((k) => p.features[k]).map((k) => <li key={k} className="before:mr-1 before:text-pink before:content-['•']">{FEATURE_LABELS[k]}</li>)}</ul>
                </button>
              ))}
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Votre entreprise</h1>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              
              {f.sector === "school" && (
                <div className="sm:col-span-2 rounded-xl border-l-4 border-l-primary bg-muted/40 p-4 space-y-4">
                  <div className="flex items-center gap-2">
                    <GraduationCap className="h-5 w-5 text-primary" />
                    <h3 className="font-semibold text-foreground text-sm">Configuration de l'établissement scolaire</h3>
                  </div>
                  
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Statut & Système d'évaluation</Label>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setF((p) => ({ ...p, schoolType: "private" }))}
                        className={`rounded-xl border p-3 text-left transition ${f.schoolType === "private" ? "border-primary bg-card ring-2 ring-primary/30" : "bg-card/50 hover:border-border"}`}
                      >
                        <p className="font-bold text-xs text-foreground">Établissement Privé</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">Système par Trimestres (T1, T2, T3)</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => setF((p) => ({ ...p, schoolType: "public" }))}
                        className={`rounded-xl border p-3 text-left transition ${f.schoolType === "public" ? "border-primary bg-card ring-2 ring-primary/30" : "bg-card/50 hover:border-border"}`}
                      >
                        <p className="font-bold text-xs text-foreground">Établissement Public</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">Système par Semestres (S1, S2)</p>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Cycles d'enseignement accueillis</Label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {[
                        { id: "maternelle", label: "Maternelle", desc: "Petite, Moyenne, Grande section" },
                        { id: "primary", label: "Primaire", desc: "CI, CP, CE1, CE2, CM1, CM2" },
                        { id: "college", label: "Collège", desc: "6ème, 5ème, 4ème, 3ème" },
                        { id: "lycee", label: "Lycée", desc: "Seconde, Première, Terminale" },
                        { id: "university", label: "Université / Supérieur", desc: "Licence, Master, Doctorat" },
                        { id: "pro", label: "Formation Professionnelle", desc: "Métiers, CAP, Certifications" },
                      ].map((cycle) => {
                        const checked = f.schoolCycles.includes(cycle.id);
                        return (
                          <button
                            key={cycle.id}
                            type="button"
                            onClick={() => {
                              setF((p) => {
                                const exists = p.schoolCycles.includes(cycle.id);
                                const next = exists ? p.schoolCycles.filter((c) => c !== cycle.id) : [...p.schoolCycles, cycle.id];
                                return { ...p, schoolCycles: next.length ? next : [cycle.id] };
                              });
                            }}
                            className={`rounded-lg border p-2.5 text-left transition ${checked ? "border-primary bg-card ring-1 ring-primary" : "bg-card/50 text-muted-foreground hover:border-border"}`}
                          >
                            <p className="font-semibold text-xs text-foreground">{cycle.label}</p>
                            <p className="text-[10px] text-muted-foreground line-clamp-1">{cycle.desc}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-1.5 sm:col-span-2"><Label>Nom de l'entreprise</Label><Input value={f.name} maxLength={80} onChange={(e) => { set("name", e.target.value); set("slug", slugify(e.target.value)); }} /></div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Adresse publique</Label>
                <div className="flex min-w-0 items-center rounded-md border bg-background px-3 text-sm text-muted-foreground focus-within:ring-2 focus-within:ring-ring"><span className="shrink-0 select-none">eloogo.app/s/</span><Input aria-label="Adresse de votre site" className="min-w-0 border-0 shadow-none focus-visible:ring-0" value={f.slug} onChange={(e) => set("slug", slugify(e.target.value))} /></div>
                <p className={`text-xs ${slugOk === false ? "text-destructive" : "text-muted-foreground"}`}>{slugOk === false ? "Déjà utilisée" : slugOk ? "Disponible" : "3 caractères minimum"}</p>
              </div>
              <div className="space-y-1.5"><Label>Téléphone</Label><PhoneInput country={f.phoneCountry} onCountry={(c) => set("phoneCountry", c)} value={f.phone} onChange={(v) => set("phone", v)} /></div>
              <div className="space-y-1.5"><Label>Email de contact</Label><Input type="email" autoComplete="email" placeholder="contact@entreprise.com" value={f.email} onChange={(e) => set("email", e.target.value)} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label>Pays</Label><CountrySelect value={f.country} onChange={(c) => setF((p) => ({ ...p, country: c, phoneCountry: c, currency: findCountry(c).currency }))} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label>Adresse</Label><AddressAutocomplete value={f.address} country={f.country} onChange={(v) => setF((x) => ({ ...x, address: v, postalCode: "" }))} onPick={(p) => setF((x) => ({ ...x, address: p.address, city: p.city || x.city, postalCode: p.postcode || x.postalCode }))} /></div>
              <div className="space-y-1.5"><Label>Ville</Label><Input autoComplete="address-level2" value={f.city} onChange={(e) => set("city", e.target.value)} /></div>
              <div className="space-y-1.5"><Label>Code postal</Label><Input autoComplete="postal-code" value={f.postalCode} onChange={(e) => set("postalCode", e.target.value)} placeholder="Code postal (si disponible)" /></div>
              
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
              {[["Secteur", SECTORS.find((s) => s.id === f.sector)?.name], ["Plan", PLANS.find((p) => p.code === f.plan)?.name], ["Entreprise", f.name], ["Téléphone", `+${findCountry(f.phoneCountry).dial} ${f.phone}`], ["Pays", findCountry(f.country).name], ["Adresse du site", `eloogo.app/s/${f.slug}`], ["Modèle", TEMPLATES.find((t) => t.id === f.template)?.name], ["Devise", f.currency]].map(([k, v]) => (
                <div key={k} className="rounded-lg bg-muted p-3"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium text-foreground">{v}</dd></div>
              ))}
            </dl>
          </>
        )}
        {step !== 0 && (
          <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            <Button className="w-full sm:w-auto" variant="ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>Retour</Button>
            {step < 4 ? <Button className="w-full sm:w-auto" disabled={!canNext} onClick={() => setStep(step + 1)}>Continuer</Button> : <Button className="w-full sm:w-auto" onClick={create}>Créer mon espace</Button>}
          </div>
        )}
      </div>
      {step === 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 shadow-[0_-8px_28px_-18px_rgba(15,23,42,0.35)] backdrop-blur-xl">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <div className="min-w-0">
              <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Votre sélection</p>
              <p className="truncate text-sm font-semibold text-foreground">{SECTORS.find((s) => s.id === f.sector)?.name ?? "Choisissez un secteur"}</p>
            </div>
            <Button className="h-11 shrink-0 rounded-xl px-6" disabled={!canNext} onClick={() => setStep(1)}>Continuer <ArrowRight className="ml-1 h-4 w-4" /></Button>
          </div>
        </div>
      )}
    </div>
  );
}

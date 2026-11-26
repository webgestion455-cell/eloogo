import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, X, Building2, ArrowRight } from "lucide-react";
import { FEATURE_LABELS, PLAN_MATRIX, type FeatureKey } from "@/lib/plan-features";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";
import { PLANS } from "@/components/marketing/content";
import { REGIONS, formatPrice, usePlanPrices, useRegion } from "@/lib/pricing";

export const Route = createFileRoute("/tarifs")({
  head: () => ({
    meta: [
      { title: "Tarifs — ElooGo" },
      { name: "description", content: "Essentiel gratuit, Pro et Business : des plans simples pour donner à votre entreprise son espace numérique complet." },
      { property: "og:title", content: "Tarifs — ElooGo" },
      { property: "og:description", content: "Des plans simples, sans engagement." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

const FAQ = [
  ["Puis-je changer de plan ?", "Oui, à tout moment depuis votre dashboard, rubrique Abonnement."],
  ["Le paiement en ligne est-il disponible ?", "Mobile Money via FedaPay dans les régions prises en charge et PayPal uniquement lorsque ces moyens sont activés. Les disponibilités sont vérifiées au moment du paiement."],
  ["Puis-je utiliser mon propre domaine ?", "Oui, avec Pro et Business : connectez un domaine existant ou achetez-en un directement depuis votre dashboard."],
  ["Mes données sont-elles isolées ?", "Oui. Chaque entreprise est isolée au niveau de la base de données."],
  ["Vous êtes un grand groupe ?", "Nous étudions vos volumes, vos sites et vos besoins d’intégration afin de proposer une offre sur devis."],
];

function Page() {
  const [yearly, setYearly] = useState(false);
  const [region, setRegion] = useRegion();
  const { data: prices } = usePlanPrices();
  const code = (n: string) => n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const priceOf = (name: string) => prices?.find((x) => x.plan_code === code(name) && x.region === region);
  return (
    <MarketingLayout>
      <PageHero eyebrow="Tarifs" title="Simple. Transparent. Sans engagement." text="Commencez gratuitement, passez au plan supérieur quand votre activité grandit. Prix adaptés à votre région. Essai gratuit de 14 jours sur Pro et Business, sans prélèvement automatique." />
      <div className="mb-10 flex justify-center px-4"><div className="inline-flex max-w-full flex-wrap justify-center rounded-full border p-1 text-sm">
        <button onClick={() => setYearly(false)} className={`rounded-full px-4 py-1.5 transition ${!yearly ? "bg-foreground text-background" : "text-muted-foreground"}`}>Mensuel</button>
        <button onClick={() => setYearly(true)} className={`rounded-full px-4 py-1.5 transition ${yearly ? "bg-foreground text-background" : "text-muted-foreground"}`}>Annuel <span className="ml-1 rounded-full bg-pink px-1.5 py-0.5 text-[10px] font-semibold text-pink-foreground">2 mois offerts</span></button>
      </div></div>
      <div className="-mt-6 mb-10 flex flex-wrap justify-center gap-2 px-5 text-xs">
        {REGIONS.map((r) => <button key={r.id} onClick={() => setRegion(r.id)} className={`rounded-full border px-3 py-1.5 transition ${region === r.id ? "border-pink bg-pink/10 font-semibold text-foreground" : "text-muted-foreground"}`}>{r.label}</button>)}
      </div>
      <section className="mx-auto grid w-full min-w-0 max-w-6xl gap-5 px-4 sm:px-5 md:grid-cols-3">
        {PLANS.map((p, i) => (
          <Reveal key={p.name} delay={i * 100} className={`flex min-w-0 flex-col rounded-3xl p-5 sm:p-8 ${p.featured ? "bg-primary text-primary-foreground shadow-deep md:-translate-y-3" : "border"}`}>
            <p className="text-sm opacity-70">{p.tagline}</p>
            <p className="mt-1 text-xl font-semibold">{p.name}</p>
            <p className="mt-6 break-words text-4xl font-semibold tracking-tight sm:text-5xl">{(() => { if (p.monthly === 0) return "Gratuit"; const pr = priceOf(p.name); if (!pr) return prices ? "Tarif indisponible" : "Chargement…"; return formatPrice(yearly ? Math.round(pr.yearly / 12) : pr.monthly, pr.currency); })()}<span className="text-base font-normal opacity-60">/mois</span></p>
            <p className="mt-1 text-xs opacity-60">{p.monthly === 0 ? "Gratuit pour toujours" : yearly ? (priceOf(p.name) ? `Facturé ${formatPrice(priceOf(p.name)!.yearly, priceOf(p.name)!.currency)} par an` : "Tarif annuel indisponible") : "Facturé chaque mois, résiliable à tout moment"}</p>
            <ul className="mt-8 flex-1 space-y-3 text-sm">
              {p.items.map((it) => <li key={it} className="flex gap-2"><Check className="h-4 w-4 shrink-0" />{it}</li>)}
            </ul>
            <Button asChild className="mt-8 rounded-full" variant={p.featured ? "secondary" : "default"}><Link to="/auth" search={{ mode: "signup" }} onClick={() => localStorage.setItem("eg-plan", code(p.name))}>{p.monthly === 0 ? "Commencer gratuitement" : `Essayer ${p.name} 14 jours`}</Link></Button>
          </Reveal>
        ))}
      </section>
      <section className="mx-auto mt-6 w-full min-w-0 max-w-6xl px-4 sm:px-5">
        <div className="grid gap-5 rounded-3xl border bg-card p-6 shadow-soft sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:p-8">
          <div className="min-w-0">
            <div className="flex items-center gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10"><Building2 className="h-5 w-5" /></span><div><p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Offre personnalisée</p><h2 className="text-2xl font-semibold">Entreprise — sur devis</h2></div></div>
            <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted-foreground">Pour les groupes, réseaux multi-sites et organisations ayant des besoins spécifiques : étude de votre organisation, volumes d’utilisateurs, configuration métier et accompagnement au déploiement. Le périmètre et le tarif sont validés avec vous avant tout engagement.</p>
          </div>
          <Button asChild className="w-full rounded-full sm:w-auto"><Link to="/contact">Contacter notre équipe <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
        </div>
      </section>
      <section className="mx-auto w-full min-w-0 max-w-6xl px-4 py-16 sm:px-5 sm:py-20">
        <h2 className="break-words text-2xl font-semibold sm:text-3xl">Comparer les fonctionnalités</h2>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">Les droits affichés correspondent aux fonctionnalités configurées pour chaque abonnement. Les moyens de paiement dépendent aussi de leur activation et de leur disponibilité dans votre région.</p>
        <div className="mt-6 overflow-x-auto rounded-2xl border bg-background">
          <table className="w-full min-w-[680px] border-collapse text-sm">
            <thead className="bg-muted/60 text-left"><tr><th className="sticky left-0 bg-muted/90 px-4 py-3 font-semibold">Fonctionnalité</th>{PLAN_MATRIX.map((p) => <th key={p.code} className="px-4 py-3 font-semibold">{p.name}</th>)}</tr></thead>
            <tbody>
              <tr className="border-t"><th className="sticky left-0 bg-background px-4 py-3 text-left font-medium">Utilisateurs inclus</th>{PLAN_MATRIX.map((p) => <td key={p.code} className="px-4 py-3">{p.features.max_users ?? "Selon le plan"}</td>)}</tr>
              <tr className="border-t"><th className="sticky left-0 bg-background px-4 py-3 text-left font-medium">Commission ElooGo sur ventes en ligne</th>{PLAN_MATRIX.map((p) => <td key={p.code} className="px-4 py-3">{p.features.online_payments ? `${p.features.commission ?? 0}%` : "Paiement en ligne non inclus"}</td>)}</tr>
              {(["custom_domain", "online_payments", "delivery_tracking", "finance", "marketing", "audit", "remove_branding", "multi_site", "priority_support"] as FeatureKey[]).map((key) => <tr key={key} className="border-t"><th className="sticky left-0 bg-background px-4 py-3 text-left font-medium">{FEATURE_LABELS[key]}</th>{PLAN_MATRIX.map((p) => <td key={p.code} className="px-4 py-3">{p.features[key] ? <span className="inline-flex items-center gap-1 text-success"><Check className="h-4 w-4" /><span className="sr-only">Inclus</span></span> : <span className="inline-flex items-center gap-1 text-muted-foreground"><X className="h-4 w-4" /><span className="sr-only">Non inclus</span></span>}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">La commission dépend du plan et du mode d’encaissement. Une commande encaissée directement par l’entreprise via ses propres moyens de paiement n’est pas un encaissement réalisé par ElooGo. Les tarifs des domaines sont affichés séparément avant paiement.</p>
      </section>
      <section className="mx-auto w-full min-w-0 max-w-3xl px-4 py-16 sm:px-5 sm:py-24">
        <h2 className="break-words text-2xl font-semibold sm:text-3xl">Questions fréquentes</h2>
        <div className="mt-8 divide-y border-y">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group py-5">
              <summary className="flex cursor-pointer list-none justify-between font-medium">{q}<span className="transition group-open:rotate-45">+</span></summary>
              <p className="mt-3 text-sm text-muted-foreground">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </MarketingLayout>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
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
  ["Le paiement en ligne est-il disponible ?", "Carte bancaire, PayPal et Mobile Money selon votre pays. Vos informations bancaires ne transitent jamais par ElooGo."],
  ["Puis-je utiliser mon propre domaine ?", "Oui, avec Pro et Business : connectez un domaine existant ou achetez-en un directement depuis votre dashboard."],
  ["Mes données sont-elles isolées ?", "Oui. Chaque entreprise est isolée au niveau de la base de données."],
];

function Page() {
  const [yearly, setYearly] = useState(false);
  const [region, setRegion] = useRegion();
  const { data: prices } = usePlanPrices();
  const code = (n: string) => n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const priceOf = (name: string) => prices?.find((x) => x.plan_code === code(name) && x.region === region);
  return (
    <MarketingLayout>
      <PageHero eyebrow="Tarifs" title="Simple. Transparent. Sans engagement." text="Commencez gratuitement, passez au plan supérieur quand votre activité grandit. Prix adaptés à votre région. Essai Pro gratuit 14 jours, sans carte." />
      <div className="mb-10 flex justify-center"><div className="inline-flex rounded-full border p-1 text-sm">
        <button onClick={() => setYearly(false)} className={`rounded-full px-4 py-1.5 transition ${!yearly ? "bg-foreground text-background" : "text-muted-foreground"}`}>Mensuel</button>
        <button onClick={() => setYearly(true)} className={`rounded-full px-4 py-1.5 transition ${yearly ? "bg-foreground text-background" : "text-muted-foreground"}`}>Annuel <span className="ml-1 rounded-full bg-pink px-1.5 py-0.5 text-[10px] font-semibold text-pink-foreground">2 mois offerts</span></button>
      </div></div>
      <div className="-mt-6 mb-10 flex flex-wrap justify-center gap-2 px-5 text-xs">
        {REGIONS.map((r) => <button key={r.id} onClick={() => setRegion(r.id)} className={`rounded-full border px-3 py-1.5 transition ${region === r.id ? "border-pink bg-pink/10 font-semibold text-foreground" : "text-muted-foreground"}`}>{r.label}</button>)}
      </div>
      <section className="mx-auto grid max-w-6xl gap-5 px-5 md:grid-cols-3">
        {PLANS.map((p, i) => (
          <Reveal key={p.name} delay={i * 100} className={`flex flex-col rounded-3xl p-8 ${p.featured ? "bg-primary text-primary-foreground shadow-deep md:-translate-y-3" : "border"}`}>
            <p className="text-sm opacity-70">{p.tagline}</p>
            <p className="mt-1 text-xl font-semibold">{p.name}</p>
            <p className="mt-6 text-5xl font-semibold tracking-tight">{(() => { const pr = priceOf(p.name); if (!pr) return `${yearly ? Math.round(p.yearly / 12 * 10) / 10 : p.monthly} €`; return formatPrice(yearly ? Math.round(pr.yearly / 12) : pr.monthly, pr.currency); })()}<span className="text-base font-normal opacity-60">/mois</span></p>
            <p className="mt-1 text-xs opacity-60">{p.monthly === 0 ? "Gratuit pour toujours" : yearly ? `Facturé ${priceOf(p.name) ? formatPrice(priceOf(p.name)!.yearly, priceOf(p.name)!.currency) : p.yearly + " €"} par an` : "Facturé chaque mois, résiliable à tout moment"}</p>
            <ul className="mt-8 flex-1 space-y-3 text-sm">
              {p.items.map((it) => <li key={it} className="flex gap-2"><Check className="h-4 w-4 shrink-0" />{it}</li>)}
            </ul>
            <Button asChild className="mt-8 rounded-full" variant={p.featured ? "secondary" : "default"}><Link to="/auth" search={{ mode: "signup" }} onClick={() => localStorage.setItem("eg-plan", code(p.name))}>{p.monthly === 0 ? "Commencer gratuitement" : `Essayer ${p.name} 14 jours`}</Link></Button>
          </Reveal>
        ))}
      </section>
      <section className="mx-auto max-w-3xl px-5 py-24">
        <h2 className="text-3xl font-semibold">Questions fréquentes</h2>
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

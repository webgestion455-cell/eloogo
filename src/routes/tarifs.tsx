import { createFileRoute, Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";
import { PLANS } from "@/components/marketing/content";

export const Route = createFileRoute("/tarifs")({
  head: () => ({
    meta: [
      { title: "Tarifs — Vitrelo" },
      { name: "description", content: "Essentiel gratuit, Pro et Business : des plans simples pour donner à votre entreprise son espace numérique complet." },
      { property: "og:title", content: "Tarifs — Vitrelo" },
      { property: "og:description", content: "Des plans simples, sans engagement." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

const FAQ = [
  ["Puis-je changer de plan ?", "Oui, à tout moment depuis votre dashboard, rubrique Abonnement."],
  ["Le paiement en ligne est-il disponible ?", "Pas encore activé. Les plans payants sont proposés en essai en attendant l'ouverture du paiement."],
  ["Puis-je utiliser mon propre domaine ?", "Avec les plans Pro et Business. La connexion de domaine sera activée prochainement."],
  ["Mes données sont-elles isolées ?", "Oui. Chaque entreprise est isolée au niveau de la base de données."],
];

function Page() {
  return (
    <MarketingLayout>
      <PageHero eyebrow="Tarifs" title="Simple. Transparent. Sans engagement." text="Commencez gratuitement, passez au plan supérieur quand votre activité grandit. Prix mensuels HT." />
      <section className="mx-auto grid max-w-6xl gap-5 px-5 md:grid-cols-3">
        {PLANS.map((p, i) => (
          <Reveal key={p.name} delay={i * 100} className={`flex flex-col rounded-3xl p-8 ${p.featured ? "bg-primary text-primary-foreground shadow-deep md:-translate-y-3" : "border"}`}>
            <p className="text-sm opacity-70">{p.tagline}</p>
            <p className="mt-1 text-xl font-semibold">{p.name}</p>
            <p className="mt-6 text-5xl font-semibold tracking-tight">{p.price}<span className="text-base font-normal opacity-60">/mois</span></p>
            <ul className="mt-8 flex-1 space-y-3 text-sm">
              {p.items.map((it) => <li key={it} className="flex gap-2"><Check className="h-4 w-4 shrink-0" />{it}</li>)}
            </ul>
            <Button asChild className="mt-8 rounded-full" variant={p.featured ? "secondary" : "default"}><Link to="/auth" search={{ mode: "signup" }}>Commencer</Link></Button>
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

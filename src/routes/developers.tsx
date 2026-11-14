import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BookOpen, Code2, KeyRound, LifeBuoy, Webhook } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/developers")({
  head: () => ({
    meta: [
      { title: "Développeurs & intégrations API — ElooGo" },
      { name: "description", content: "Espace développeurs ElooGo : informations sur les intégrations, la sécurité des accès et l'accompagnement technique." },
      { property: "og:title", content: "Développeurs & intégrations API — ElooGo" },
      { property: "og:description", content: "Préparez vos intégrations avec ElooGo et contactez notre équipe technique." },
      { property: "og:type", content: "website" },
      { name: "robots", content: "index,follow" },
    ],
  }),
  component: DevelopersPage,
});

const TOPICS = [
  { icon: Code2, title: "Intégration à votre système", text: "Connectez vos outils et vos processus métier à votre environnement ElooGo selon les interfaces et accès disponibles pour votre projet." },
  { icon: KeyRound, title: "Accès et authentification", text: "Les accès techniques doivent être délivrés et configurés de manière sécurisée. Ne partagez jamais une clé secrète dans un message public ou dans votre code côté navigateur." },
  { icon: Webhook, title: "Événements et automatisations", text: "Définissons ensemble les événements, notifications et échanges nécessaires à votre intégration avant toute mise en production." },
  { icon: BookOpen, title: "Documentation technique", text: "Notre équipe vous accompagne pour confirmer les ressources, formats, autorisations et environnements adaptés à votre cas d'usage." },
];

function DevelopersPage() {
  return (
    <MarketingLayout>
      <PageHero eyebrow="ElooGo Developers" title="Connectez ElooGo à vos outils." text="Un espace dédié aux entreprises et équipes techniques qui souhaitent préparer une intégration avec ElooGo." />
      <section className="mx-auto max-w-6xl px-5 pb-16">
        <div className="grid gap-4 sm:grid-cols-2">
          {TOPICS.map((item, index) => (
            <Reveal key={item.title} delay={(index % 2) * 80} className="rounded-2xl border p-6 sm:p-7">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary"><item.icon className="h-5 w-5" /></span>
              <h2 className="mt-5 text-lg font-semibold">{item.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.text}</p>
            </Reveal>
          ))}
        </div>
        <Reveal className="mt-8 border-y py-8 sm:py-10">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 text-sm font-medium text-primary"><LifeBuoy className="h-4 w-4" /> Accompagnement technique</div>
              <h2 className="mt-3 text-2xl font-semibold">Vous avez un projet d'intégration ?</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Décrivez votre besoin à notre équipe. Nous pourrons confirmer le périmètre technique, les accès disponibles et les étapes de validation avant le déploiement.</p>
            </div>
            <Button asChild className="shrink-0 rounded-full"><Link to="/contact">Contacter l'équipe <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
          </div>
        </Reveal>
      </section>
    </MarketingLayout>
  );
}

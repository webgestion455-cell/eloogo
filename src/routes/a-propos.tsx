import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Building2, Globe2, Layers3, Workflow } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/a-propos")({
  head: () => ({
    meta: [
      { title: "À propos d’ElooGo — La plateforme qui accompagne les entreprises" },
      { name: "description", content: "Découvrez ElooGo, une plateforme SaaS intégrée pour digitaliser, organiser et développer les activités des entreprises." },
      { property: "og:title", content: "À propos d’ElooGo" },
      { property: "og:description", content: "Une plateforme intégrée au service de la croissance des entreprises." },
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/a-propos" }],
  }),
  component: Page,
});

const PILLARS = [
  { icon: Layers3, title: "Un environnement intégré", text: "Un site public, un tableau de bord et des outils métier réunis dans un même espace, plutôt qu’une succession d’applications déconnectées." },
  { icon: Workflow, title: "Des opérations mieux organisées", text: "Centralisez les équipes, les rôles, les clients, les commandes, les réservations, les communications et les indicateurs utiles à votre activité." },
  { icon: Building2, title: "Une plateforme pensée pour les entreprises", text: "Des parcours adaptés à différents secteurs, avec des fonctionnalités et des niveaux d’accès qui évoluent avec l’organisation." },
  { icon: Globe2, title: "Une ambition ouverte sur le monde", text: "Accompagner des entreprises de différentes régions, langues et devises, avec une expérience conçue pour évoluer à l’international." },
];

function Page() {
  return (
    <MarketingLayout>
      <PageHero eyebrow="À propos d’ElooGo" title="Le numérique de votre entreprise, réuni au même endroit." text="ElooGo est une plateforme SaaS intégrée qui aide les entreprises à gérer leurs activités, développer leur présence en ligne et structurer leur croissance." />
      <section className="mx-auto grid max-w-6xl gap-12 px-5 py-12 md:grid-cols-[1.15fr_0.85fr] md:py-20">
        <Reveal className="space-y-5">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Notre mission</p>
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Rendre la gestion et la digitalisation plus accessibles.</h2>
          <p className="leading-7 text-muted-foreground">Les entreprises doivent souvent assembler plusieurs outils pour présenter leurs services, suivre leurs opérations, coordonner leurs équipes et communiquer avec leurs clients. Cette fragmentation crée des coûts, des pertes d’information et de la complexité.</p>
          <p className="leading-7 text-muted-foreground">ElooGo rassemble ces usages dans un environnement cohérent. L’objectif est de donner aux dirigeants et à leurs équipes une vision plus claire de leur activité, tout en leur permettant de consacrer davantage de temps à leurs clients et à leur développement.</p>
        </Reveal>
        <Reveal delay={100} className="rounded-3xl border bg-card p-7 sm:p-9">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Notre vision</p>
          <h2 className="mt-4 text-2xl font-semibold">Une infrastructure numérique qui grandit avec chaque entreprise.</h2>
          <p className="mt-4 text-sm leading-7 text-muted-foreground">Nous voulons faire d’ElooGo un socle fiable et évolutif pour les entreprises, des petites structures aux organisations multi-sites, avec une expérience accessible et des outils adaptés aux réalités de chaque secteur.</p>
        </Reveal>
      </section>
      <section className="mx-auto max-w-6xl px-5 pb-14 md:pb-20">
        <div className="grid gap-4 sm:grid-cols-2">
          {PILLARS.map((item, i) => (
            <Reveal key={item.title} delay={(i % 2) * 80} className="rounded-2xl border p-7">
              <item.icon className="h-6 w-6 text-primary" />
              <h3 className="mt-5 text-lg font-semibold">{item.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.text}</p>
            </Reveal>
          ))}
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-5 pb-16">
        <div className="rounded-3xl bg-muted/50 p-7 sm:p-10">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">À qui s’adresse ElooGo ?</p>
          <h2 className="mt-3 text-2xl font-semibold">Aux équipes qui veulent mieux piloter leur activité.</h2>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground">Commerce, restauration, enseignement, santé, hôtellerie, BTP, services et autres activités : ElooGo propose des espaces et des modules adaptés aux besoins opérationnels de chaque organisation. Les fonctionnalités effectivement disponibles dépendent du secteur et du plan souscrit.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild className="rounded-full"><Link to="/secteurs">Découvrir les secteurs <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
            <Button asChild variant="outline" className="rounded-full"><Link to="/contact">Parler à notre équipe</Link></Button>
          </div>
        </div>
      </section>
    </MarketingLayout>
  );
}

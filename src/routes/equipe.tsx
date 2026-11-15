import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BriefcaseBusiness, Code2, Headset, Handshake, ShieldCheck } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/equipe")({
  head: () => ({
    meta: [
      { title: "Notre équipe — ElooGo" },
      { name: "description", content: "Découvrez l’organisation humaine derrière ElooGo et notre approche transparente de l’accompagnement." },
      { property: "og:title", content: "Notre équipe — ElooGo" },
      { property: "og:description", content: "Une direction fondatrice impliquée, des compétences produit et un réseau de partenaires en développement." },
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/equipe" }],
  }),
  component: Page,
});

const ROLES = [
  { icon: BriefcaseBusiness, title: "Direction & produit", text: "Pilotage de la vision, des priorités produit, de la qualité de service et des relations avec les entreprises." },
  { icon: Code2, title: "Conception & technologie", text: "Développement de la plateforme, maintenance, sécurité applicative et amélioration continue des parcours." },
  { icon: Headset, title: "Relation & accompagnement", text: "Écoute des besoins, démonstrations, aide à la prise en main et suivi des demandes clients." },
];

function Page() {
  return (
    <MarketingLayout>
      <PageHero eyebrow="LES PERSONNES DERRIÈRE LE PRODUIT" title="Une équipe impliquée, une relation directe." text="ElooGo est aujourd’hui piloté par une direction fondatrice basée au Bénin. Nous choisissons la transparence : chaque personne présentée publiquement doit être réelle, identifiée et avoir donné son accord." />
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-10 md:grid-cols-[.85fr_1.15fr] md:py-16">
        <Reveal className="relative overflow-hidden rounded-[2rem] border bg-gradient-to-br from-primary/15 via-muted to-violet-500/10 p-8 md:p-10">
          <div className="mx-auto flex aspect-square max-w-[250px] items-center justify-center rounded-full border border-primary/20 bg-background/70 shadow-inner"><div className="flex h-36 w-36 items-center justify-center rounded-full bg-primary/10"><BriefcaseBusiness className="h-16 w-16 text-primary" /></div></div>
          <div className="mt-7 text-center"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Organisation actuelle</p><h2 className="mt-2 text-2xl font-semibold">Direction fondatrice</h2><p className="mt-2 text-sm text-muted-foreground">Pilotage depuis le Bénin</p></div>
        </Reveal>
        <Reveal delay={90}>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Une relation sans intermédiaire inutile</p>
          <h2 className="mt-3 text-3xl font-semibold md:text-4xl">Le produit reste proche des entreprises qui l’utilisent.</h2>
          <p className="mt-5 leading-7 text-muted-foreground">La direction fondatrice suit directement les évolutions du produit, les retours d’utilisation et les échanges commerciaux. Selon la nature d’un projet, des prestataires ou partenaires indépendants peuvent être sollicités après accord et vérification de leur disponibilité.</p>
          <p className="mt-4 leading-7 text-muted-foreground">Nous ne publions pas de faux portraits, de collaborateurs fictifs ni de bureaux que nous ne possédons pas. Les noms, fonctions et photos de futurs membres ou partenaires seront ajoutés uniquement avec leur consentement.</p>
          <Button asChild variant="outline" className="mt-7 rounded-full"><Link to="/contact">Contacter ElooGo <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
        </Reveal>
      </section>
      <section className="mx-auto max-w-6xl px-5 pb-16">
        <Reveal><h2 className="text-3xl font-semibold md:text-4xl">Les responsabilités au cœur du travail</h2><p className="mt-3 max-w-2xl text-muted-foreground">Ces domaines décrivent les responsabilités prises en charge aujourd’hui, et non une liste de salariés fictifs.</p></Reveal>
        <div className="mt-8 grid gap-4 md:grid-cols-3">{ROLES.map((role, i) => <Reveal key={role.title} delay={i * 70} className="rounded-3xl border p-7"><role.icon className="h-7 w-7 text-primary" /><h3 className="mt-5 text-lg font-semibold">{role.title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{role.text}</p></Reveal>)}</div>
      </section>
      <section className="mx-auto max-w-6xl px-5 pb-20"><div className="flex flex-col gap-5 rounded-3xl border bg-muted/30 p-7 md:flex-row md:items-center md:justify-between md:p-10"><div><Handshake className="h-7 w-7 text-primary" /><h2 className="mt-3 text-2xl font-semibold">Vous souhaitez rejoindre le réseau ElooGo ?</h2><p className="mt-2 max-w-xl text-sm text-muted-foreground">Nous étudions les candidatures de partenaires locaux et de spécialistes capables d’accompagner réellement nos clients.</p></div><Button asChild className="rounded-full"><Link to="/partenaires">Découvrir le partenariat <ArrowRight className="ml-2 h-4 w-4" /></Link></Button></div></section>
    </MarketingLayout>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BriefcaseBusiness, CheckCircle2, Code2, Handshake, Headset, Lightbulb, ShieldCheck, Users } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/equipe")({
  head: () => ({
    meta: [
      { title: "Notre équipe — Les personnes derrière ElooGo" },
      { name: "description", content: "Découvrez l’organisation, les responsabilités et la méthode de travail derrière ElooGo, avec une présentation transparente de l’équipe actuelle." },
      { property: "og:title", content: "Notre équipe — ElooGo" },
      { property: "og:description", content: "Une direction fondatrice impliquée, une approche produit rigoureuse et un réseau de partenaires mobilisé selon les projets." },
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/equipe" }],
  }),
  component: Page,
});

const DOMAINS = [
  { icon: BriefcaseBusiness, title: "Direction & stratégie produit", text: "Définition de la vision, priorisation des besoins, suivi des évolutions et cohérence entre les fonctionnalités proposées aux entreprises." },
  { icon: Code2, title: "Conception & technologie", text: "Architecture applicative, développement, maintenance, qualité logicielle et amélioration des parcours sur les différents appareils." },
  { icon: Headset, title: "Relation & accompagnement", text: "Compréhension des besoins, présentation de la plateforme, aide à la prise en main et suivi des demandes adressées à ElooGo." },
  { icon: ShieldCheck, title: "Qualité & confiance", text: "Attention portée à la fiabilité, à la protection des accès, à la clarté des informations et à la correction des problèmes signalés." },
];

const METHOD = [
  ["Écouter", "Comprendre le contexte de l’entreprise avant de recommander une fonctionnalité ou une configuration."],
  ["Clarifier", "Présenter ce qui est disponible, ce qui dépend de l’offre et ce qui doit être confirmé avant tout engagement."],
  ["Réaliser", "Organiser le travail produit et technique par étapes, avec des vérifications avant la mise en service."],
  ["Suivre", "Recueillir les retours et faire évoluer la plateforme en fonction des usages et des priorités."],
];

function Page() {
  return (
    <MarketingLayout>
      <PageHero eyebrow="L’ÉQUIPE · ORGANISATION ET RESPONSABILITÉS" title="Une équipe proche du produit et des entreprises." text="ElooGo est aujourd’hui piloté par une direction fondatrice basée au Bénin. Nous présentons notre organisation telle qu’elle est, sans inventer de collaborateurs, de bureaux ou de représentations locales." />
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-10 md:grid-cols-[.85fr_1.15fr] md:py-16">
        <Reveal className="relative overflow-hidden rounded-[2rem] border bg-gradient-to-br from-primary/15 via-muted to-violet-500/10 p-8 md:p-10">
          <div className="mx-auto flex aspect-square max-w-[250px] items-center justify-center rounded-full border border-primary/20 bg-background/70 shadow-inner"><div className="flex h-36 w-36 items-center justify-center rounded-full bg-primary/10"><BriefcaseBusiness className="h-16 w-16 text-primary" /></div></div>
          <div className="mt-7 text-center"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Organisation actuelle</p><h2 className="mt-2 text-2xl font-semibold">Direction fondatrice</h2><p className="mt-2 text-sm text-muted-foreground">Pilotage depuis le Bénin</p></div>
        </Reveal>
        <Reveal delay={90}>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Une responsabilité directe</p>
          <h2 className="mt-3 text-3xl font-semibold md:text-4xl">Un pilotage impliqué, du besoin à l’amélioration du produit.</h2>
          <p className="mt-5 leading-7 text-muted-foreground">La direction fondatrice suit les évolutions du produit, les retours d’utilisation, les priorités techniques et les échanges commerciaux. Cette proximité permet de conserver une vision cohérente entre les besoins observés sur le terrain et les décisions de conception.</p>
          <p className="mt-4 leading-7 text-muted-foreground">Selon la nature d’un projet, des prestataires ou partenaires indépendants peuvent être sollicités après vérification de leurs compétences, de leur disponibilité et du périmètre de leur intervention. Leur contribution ne constitue pas une présence permanente ni une équipe locale annoncée par défaut.</p>
          <Button asChild variant="outline" className="mt-7 rounded-full"><Link to="/contact">Échanger avec ElooGo <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
        </Reveal>
      </section>

      <section className="border-y bg-muted/20 py-16 md:py-20">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal><p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Nos domaines de responsabilité</p><h2 className="mt-3 max-w-3xl text-3xl font-semibold md:text-4xl">Les compétences mobilisées pour faire évoluer ElooGo.</h2><p className="mt-4 max-w-2xl leading-7 text-muted-foreground">Les domaines ci-dessous décrivent les responsabilités opérationnelles du projet. Ils ne représentent pas un annuaire de salariés ou une liste de postes occupés par des personnes fictives.</p></Reveal>
          <div className="mt-9 grid gap-4 sm:grid-cols-2">{DOMAINS.map((item, i) => <Reveal key={item.title} delay={i * 60} className="rounded-3xl border bg-card p-7"><item.icon className="h-7 w-7 text-primary" /><h3 className="mt-5 text-xl font-semibold">{item.title}</h3><p className="mt-3 text-sm leading-7 text-muted-foreground">{item.text}</p></Reveal>)}</div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16 md:py-20">
        <Reveal><p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Notre méthode de travail</p><h2 className="mt-3 max-w-2xl text-3xl font-semibold md:text-4xl">Une démarche structurée et compréhensible.</h2></Reveal>
        <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{METHOD.map(([title, text], i) => <Reveal key={title} delay={i * 60} className="rounded-3xl border p-6"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><span className="font-semibold">{i + 1}</span></span><h3 className="mt-5 text-lg font-semibold">{title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p></Reveal>)}</div>
      </section>

      <section className="bg-muted/20 py-16 md:py-20">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 md:grid-cols-[.9fr_1.1fr] md:items-center">
          <Reveal><div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Users className="h-8 w-8" /></div><h2 className="mt-5 text-3xl font-semibold md:text-4xl">Des collaborations encadrées par les besoins réels.</h2><p className="mt-4 leading-7 text-muted-foreground">Nous privilégions les collaborations utiles, avec un rôle défini, un périmètre clair et une disponibilité confirmée. Les partenariats peuvent concerner l’expertise technique, l’accompagnement des entreprises, la formation ou le développement commercial.</p></Reveal>
          <Reveal delay={90} className="rounded-3xl border bg-card p-7 md:p-9"><Handshake className="h-7 w-7 text-primary" /><h3 className="mt-4 text-2xl font-semibold">Vous souhaitez collaborer avec ElooGo ?</h3><p className="mt-3 leading-7 text-muted-foreground">Présentez votre expérience, votre domaine d’intervention et le type de collaboration envisagé. Chaque proposition est examinée selon les besoins du moment ; aucune mission n’est garantie avant accord explicite.</p><div className="mt-6 flex flex-wrap gap-3"><Button asChild className="rounded-full"><Link to="/partenaires">Proposer un partenariat <ArrowRight className="ml-2 h-4 w-4" /></Link></Button><Button asChild variant="outline" className="rounded-full"><Link to="/carrieres">Voir les opportunités</Link></Button></div></Reveal>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-5 py-16 md:py-20">
        <Reveal><h2 className="text-3xl font-semibold md:text-4xl">Questions fréquentes</h2></Reveal>
        <div className="mt-7 divide-y rounded-2xl border px-6">{[
          ["Combien de personnes composent l’équipe ElooGo ?", "La communication publique présente l’organisation actuelle autour d’une direction fondatrice. Nous n’affichons pas de chiffre d’effectif qui ne pourrait pas être vérifié."],
          ["Où se trouve l’équipe ?", "Le pilotage de l’entreprise et de l’accompagnement est assuré depuis le Bénin. Nous ne déclarons pas de bureaux permanents dans d’autres pays."],
          ["ElooGo travaille-t-il avec des partenaires ?", "Des prestataires et partenaires indépendants peuvent être mobilisés selon les projets, après vérification de leur disponibilité et définition de leur mission."],
          ["Comment contacter l’équipe ?", "Vous pouvez utiliser la page Contact pour présenter votre besoin. Pour une proposition de collaboration, la page Partenaires est également disponible."],
        ].map(([q, a]) => <details key={q} className="group py-5"><summary className="cursor-pointer list-none pr-6 font-semibold">{q}<span className="float-right text-primary transition group-open:rotate-45">＋</span></summary><p className="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground">{a}</p></details>)}</div>
      </section>
    </MarketingLayout>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, CheckCircle2, Clock3, Globe2, Languages, MapPin, MessageCircle, Monitor, ShieldCheck, Video } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/accompagnement-international")({
  head: () => ({
    meta: [
      { title: "Accompagnement international — ElooGo" },
      { name: "description", content: "Découvrez les modalités d’accompagnement à distance d’ElooGo, sa base opérationnelle au Bénin et la couverture linguistique actuellement confirmée." },
      { property: "og:title", content: "Accompagnement international — ElooGo" },
      { property: "og:description", content: "Un accompagnement à distance, coordonné depuis le Bénin et confirmé selon chaque projet." },
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/accompagnement-international" }],
  }),
  component: Page,
});

const MODES = [
  { icon: MessageCircle, title: "Premier échange", text: "Vous nous présentez votre entreprise, votre pays, votre secteur et les objectifs que vous souhaitez atteindre avec ElooGo." },
  { icon: Video, title: "Présentation à distance", text: "Une démonstration peut être organisée sur rendez-vous, sous réserve de confirmation du créneau et des personnes disponibles." },
  { icon: Monitor, title: "Découverte de la plateforme", text: "Nous vous orientons vers les fonctionnalités et les informations utiles pour comprendre les possibilités adaptées à votre activité." },
  { icon: ShieldCheck, title: "Périmètre confirmé", text: "Avant toute mise en œuvre spécifique, nous clarifions les fonctions concernées, les éventuelles dépendances et les limites du service." },
];

const POINTS = [
  ["Une couverture annoncée sans ambiguïté", "Le français est la langue de travail actuellement confirmée pour les échanges commerciaux et l’assistance."],
  ["Une coordination centralisée", "Le pilotage de l’accompagnement est assuré depuis le Bénin. Les demandes à distance sont étudiées au cas par cas."],
  ["Des engagements adaptés au projet", "Les délais, le format de démonstration et les éventuels besoins spécifiques sont confirmés avant tout engagement."],
];

function Page() {
  return (
    <MarketingLayout>
      <PageHero eyebrow="ACCOMPAGNEMENT INTERNATIONAL · COUVERTURE ET MODALITÉS" title="ElooGo accessible en ligne, un accompagnement humain clairement défini." text="Nous étudions les demandes d’entreprises situées au Bénin et à l’international. Notre coordination est basée au Bénin et les modalités d’accompagnement sont confirmées en fonction de chaque projet." />
      <section className="mx-auto max-w-6xl px-5 py-10 md:py-16">
        <div className="grid gap-4 md:grid-cols-2">
          <Reveal className="rounded-3xl border bg-card p-7 md:p-9"><Languages className="h-7 w-7 text-primary" /><p className="mt-5 text-sm font-semibold uppercase tracking-[0.15em] text-primary">Langue actuellement confirmée</p><h2 className="mt-2 text-3xl font-semibold">Français</h2><p className="mt-3 leading-7 text-muted-foreground">Le français est la langue de travail prise en charge pour les échanges commerciaux, les démonstrations et l’assistance. Une demande dans une autre langue peut être étudiée, mais la disponibilité d’un interlocuteur bilingue n’est pas garantie.</p></Reveal>
          <Reveal delay={80} className="rounded-3xl border bg-card p-7 md:p-9"><MapPin className="h-7 w-7 text-primary" /><p className="mt-5 text-sm font-semibold uppercase tracking-[0.15em] text-primary">Base opérationnelle</p><h2 className="mt-2 text-3xl font-semibold">Bénin</h2><p className="mt-3 leading-7 text-muted-foreground">Le pilotage et la coordination de l’accompagnement ElooGo sont assurés depuis le Bénin. Nous ne déclarons pas de bureaux ni d’équipes locales permanentes dans d’autres pays.</p></Reveal>
        </div>
      </section>

      <section className="border-y bg-muted/20 py-16 md:py-20">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal><p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Notre couverture</p><h2 className="mt-3 max-w-3xl text-3xl font-semibold md:text-4xl">Une disponibilité étudiée à partir de votre situation réelle.</h2><p className="mt-4 max-w-2xl leading-7 text-muted-foreground">L’accès à la plateforme en ligne ne signifie pas qu’une équipe locale ou une intervention sur site est disponible dans chaque pays. Nous distinguons l’accès au produit, l’assistance à distance et les prestations nécessitant une présence physique.</p></Reveal>
          <div className="mt-9 grid gap-4 md:grid-cols-3">{POINTS.map(([title, text], i) => <Reveal key={title} delay={i * 70} className="rounded-3xl border bg-card p-7"><CheckCircle2 className="h-6 w-6 text-primary" /><h3 className="mt-5 text-lg font-semibold">{title}</h3><p className="mt-2 text-sm leading-7 text-muted-foreground">{text}</p></Reveal>)}</div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16 md:py-20">
        <Reveal><p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Comment se déroule l’accompagnement ?</p><h2 className="mt-3 text-3xl font-semibold md:text-4xl">Quatre étapes, de votre demande à la prise en main.</h2><p className="mt-4 max-w-2xl leading-7 text-muted-foreground">Le parcours est organisé à distance. Chaque étape dépend de la nature de votre demande et des disponibilités confirmées par l’équipe.</p></Reveal>
        <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{MODES.map((item, i) => <Reveal key={item.title} delay={i * 60} className="rounded-3xl border p-6"><item.icon className="h-7 w-7 text-primary" /><span className="mt-5 block text-xs font-semibold uppercase tracking-widest text-muted-foreground">Étape {i + 1}</span><h3 className="mt-2 text-lg font-semibold">{item.title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{item.text}</p></Reveal>)}</div>
      </section>

      <section className="bg-muted/20 py-16 md:py-20">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 md:grid-cols-[1fr_1fr] md:items-center">
          <Reveal><p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Pour les entreprises hors du Bénin</p><h2 className="mt-3 text-3xl font-semibold md:text-4xl">Préparons un échange adapté à votre marché.</h2><p className="mt-4 leading-7 text-muted-foreground">Pour étudier votre demande, nous avons besoin de comprendre votre pays d’activité, votre secteur, la taille de votre organisation et les fonctionnalités que vous souhaitez utiliser. Ces éléments permettent de vous répondre sans promettre une couverture ou un service qui n’aurait pas été confirmé.</p><Button asChild className="mt-7 rounded-full"><Link to="/contact">Présenter mon projet <ArrowRight className="ml-2 h-4 w-4" /></Link></Button></Reveal>
          <Reveal delay={80} className="rounded-3xl border bg-card p-7 md:p-9"><Globe2 className="h-8 w-8 text-primary" /><h3 className="mt-4 text-2xl font-semibold">Informations utiles à préparer</h3><ul className="mt-5 space-y-4">{["Votre pays et votre fuseau horaire", "Votre secteur et une courte présentation de l’activité", "Les fonctions ElooGo qui vous intéressent", "Votre préférence pour un échange écrit ou une démonstration"].map((item) => <li key={item} className="flex gap-3 text-sm leading-6 text-muted-foreground"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" />{item}</li>)}</ul></Reveal>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-5 py-16 md:py-20">
        <Reveal><h2 className="text-3xl font-semibold md:text-4xl">Questions fréquentes</h2></Reveal>
        <div className="mt-7 divide-y rounded-2xl border px-6">{[
          ["ElooGo peut-il être utilisé depuis un autre pays ?", "La plateforme est accessible en ligne. Les fonctions disponibles dépendent de la configuration de l’espace, du service concerné et des conditions applicables. Contactez-nous pour confirmer votre cas."],
          ["Dans quelles langues l’assistance est-elle disponible ?", "Le français est actuellement la langue de travail confirmée. Toute autre langue doit faire l’objet d’une vérification de disponibilité avant confirmation."],
          ["Avez-vous des bureaux ou des agents dans d’autres pays ?", "Nous ne déclarons pas de bureaux ni d’équipes locales permanentes hors du Bénin. Une intervention locale ne peut être envisagée que si un partenaire réel est identifié et disponible."],
          ["Pouvez-vous organiser une démonstration à distance ?", "Une démonstration peut être proposée sur rendez-vous, après un premier échange et sous réserve de confirmation du créneau."],
          ["Quels sont les délais de réponse ?", "Le délai dépend du volume de demandes et de la nature du projet. Un délai indicatif est communiqué lors de la prise de contact lorsqu’il peut être confirmé."],
        ].map(([q, a]) => <details key={q} className="group py-5"><summary className="cursor-pointer list-none pr-6 font-semibold">{q}<span className="float-right text-primary transition group-open:rotate-45">＋</span></summary><p className="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground">{a}</p></details>)}</div>
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-20"><div className="rounded-3xl bg-primary p-8 text-primary-foreground md:p-12"><p className="text-sm font-semibold uppercase tracking-[0.15em] text-primary-foreground/70">Parlons de votre besoin</p><h2 className="mt-3 max-w-2xl text-3xl font-semibold md:text-4xl">Votre pays ou votre projet nécessite une précision ?</h2><p className="mt-4 max-w-2xl text-primary-foreground/75">Présentez-nous votre contexte. Nous vous préciserons le canal de contact, la langue et les modalités possibles avant tout engagement.</p><Button asChild variant="secondary" className="mt-7 rounded-full"><Link to="/contact">Contacter l’équipe ElooGo <ArrowRight className="ml-2 h-4 w-4" /></Link></Button></div></section>
    </MarketingLayout>
  );
}

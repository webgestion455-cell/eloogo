import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Building2, CheckCircle2, Compass, Layers3, MessageCircle, MonitorSmartphone, ShieldCheck, Sparkles, Workflow } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";
import { Button } from "@/components/ui/button";
import productImage from "@/assets/hero-vitrelo.jpg";
import brandImage from "@/assets/bg-eloogo.jpg";

export const Route = createFileRoute("/a-propos")({
  head: () => ({
    meta: [
      { title: "À propos d’ElooGo — La plateforme numérique des entreprises" },
      { name: "description", content: "Découvrez la mission d’ElooGo, sa plateforme SaaS, ses domaines d’usage et les principes qui guident sa conception et son accompagnement." },
      { property: "og:title", content: "À propos d’ElooGo" },
      { property: "og:description", content: "Une plateforme numérique conçue pour réunir présence en ligne, outils métier et relation client." },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/a-propos" }],
  }),
  component: Page,
});

const PILLARS = [
  { icon: Building2, title: "Comprendre les réalités des entreprises", text: "Les besoins d’une activité évoluent : présenter son offre, recevoir des demandes, organiser les opérations et garder le contact avec ses clients. ElooGo conçoit ses parcours à partir de ces usages concrets." },
  { icon: Layers3, title: "Réunir les outils dans un même environnement", text: "La plateforme rassemble un site public, un espace de gestion et des fonctionnalités adaptées au secteur. L’objectif est de limiter la dispersion entre des outils isolés." },
  { icon: MessageCircle, title: "Mieux suivre la relation client", text: "Avec ElooGo Live, les échanges par chat et e-mail peuvent être centralisés afin de retrouver le contexte d’une demande et d’organiser les réponses." },
];

const PRINCIPLES = [
  ["Utilité avant complexité", "Nous cherchons à rendre les fonctions compréhensibles et directement exploitables, sans ajouter de complexité inutile aux équipes."],
  ["Adaptation au métier", "Les parcours et les outils tiennent compte des besoins propres aux différents secteurs d’activité pris en charge par la plateforme."],
  ["Transparence", "Nous distinguons les fonctions disponibles, les évolutions en cours et les services qui nécessitent une confirmation préalable."],
  ["Amélioration continue", "Les retours des entreprises, les tests et l’observation des usages orientent les corrections et les évolutions du produit."],
];

const STEPS = [
  ["01", "Présenter son activité", "Mettre à disposition un espace public pour expliquer son activité, ses services et ses informations utiles."],
  ["02", "Gérer son quotidien", "Retrouver les outils et les informations de son activité dans un espace de gestion dédié."],
  ["03", "Échanger avec ses clients", "Recevoir et suivre les demandes sur les canaux proposés par les fonctionnalités activées."],
  ["04", "Faire évoluer son organisation", "Faire évoluer progressivement son utilisation selon ses besoins, son secteur et les options disponibles."],
];

function Page() {
  return (
    <MarketingLayout>
      <PageHero eyebrow="L’ENTREPRISE · NOTRE HISTOIRE ET NOTRE MISSION" title="Le numérique professionnel, dans un environnement plus cohérent." text="ElooGo est une plateforme SaaS conçue pour aider les entreprises à présenter leur activité, structurer leur gestion et mieux organiser leurs échanges avec leurs clients." />
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-10 md:grid-cols-[1fr_1fr] md:py-16">
        <Reveal>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Notre raison d’être</p>
          <h2 className="mt-3 text-3xl font-semibold leading-tight md:text-4xl">Rendre les outils numériques plus accessibles, plus lisibles et mieux reliés.</h2>
          <p className="mt-5 leading-7 text-muted-foreground">Une entreprise ne devrait pas avoir à assembler seule une multitude de services pour exister en ligne, organiser son activité et répondre à ses clients. ElooGo vise à réunir ces besoins dans un environnement unique, avec des espaces et des fonctionnalités adaptés au métier de chaque organisation.</p>
          <p className="mt-4 leading-7 text-muted-foreground">Le produit est développé et piloté depuis le Bénin. Il s’adresse aux entreprises qui souhaitent structurer progressivement leur présence numérique et leurs opérations, quelle que soit leur taille, dans la limite des fonctionnalités effectivement proposées.</p>
          <Button asChild className="mt-7 rounded-full"><Link to="/fonctionnalites">Explorer les fonctionnalités <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
        </Reveal>
        <Reveal delay={100} className="relative">
          <div className="absolute -inset-4 rounded-[2rem] bg-gradient-to-br from-primary/15 via-transparent to-violet-500/15 blur-2xl" />
          <img src={productImage} alt="Illustration de l’environnement numérique ElooGo" className="relative aspect-[4/3] w-full rounded-3xl border object-cover shadow-2xl" />
          <div className="absolute -bottom-5 -left-3 flex items-center gap-3 rounded-2xl border bg-background/95 p-4 shadow-xl backdrop-blur">
            <span className="rounded-xl bg-primary/10 p-3 text-primary"><Sparkles className="h-5 w-5" /></span>
            <span><strong className="block text-sm">Un environnement unifié</strong><small className="text-muted-foreground">Site · Gestion · Relation client</small></span>
          </div>
        </Reveal>
      </section>

      <section className="border-y bg-muted/20">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-14 md:grid-cols-[.8fr_1.2fr] md:py-20">
          <Reveal><p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Notre ambition</p><h2 className="mt-3 text-3xl font-semibold md:text-4xl">Faire gagner en clarté, pas ajouter un outil de plus.</h2></Reveal>
          <Reveal delay={80}><p className="text-lg leading-8 text-muted-foreground">Nous voulons aider les équipes à passer plus facilement de la présentation de leur activité à sa gestion quotidienne, puis au suivi de leurs clients. Cette ambition guide les choix d’expérience, la conception des fonctionnalités et les priorités d’amélioration d’ElooGo.</p><p className="mt-4 leading-7 text-muted-foreground">ElooGo évolue progressivement. Les modules, intégrations, conditions d’accès et niveaux de service peuvent dépendre de l’offre souscrite et de la disponibilité effective de chaque fonction. Les informations commerciales communiquées avant l’activation restent la référence pour chaque entreprise.</p></Reveal>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16 md:py-20">
        <Reveal><p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">La plateforme</p><h2 className="mt-3 max-w-3xl text-3xl font-semibold md:text-4xl">Trois dimensions complémentaires pour accompagner l’activité.</h2><p className="mt-4 max-w-2xl leading-7 text-muted-foreground">Chaque entreprise dispose d’un environnement qui lui est propre. Les fonctions accessibles dépendent du secteur et de la configuration de son espace.</p></Reveal>
        <div className="mt-9 grid gap-4 md:grid-cols-3">
          <Reveal className="rounded-3xl border bg-card p-7"><MonitorSmartphone className="h-7 w-7 text-primary" /><h3 className="mt-5 text-xl font-semibold">Présence en ligne</h3><p className="mt-3 text-sm leading-6 text-muted-foreground">Un site public pour présenter l’entreprise, ses activités, ses services et les informations destinées à ses visiteurs.</p></Reveal>
          <Reveal delay={70} className="rounded-3xl border bg-card p-7"><Workflow className="h-7 w-7 text-primary" /><h3 className="mt-5 text-xl font-semibold">Gestion métier</h3><p className="mt-3 text-sm leading-6 text-muted-foreground">Un espace de travail et des outils organisés selon le secteur d’activité, pour retrouver les fonctions utiles au quotidien.</p></Reveal>
          <Reveal delay={140} className="rounded-3xl border bg-card p-7"><MessageCircle className="h-7 w-7 text-primary" /><h3 className="mt-5 text-xl font-semibold">Relation client</h3><p className="mt-3 text-sm leading-6 text-muted-foreground">ElooGo Live permet de gérer les conversations clients par chat et e-mail dans une boîte de réception organisée.</p></Reveal>
        </div>
        <div className="mt-8 flex flex-wrap gap-3"><Button asChild className="rounded-full"><Link to="/secteurs">Voir les secteurs couverts <ArrowRight className="ml-2 h-4 w-4" /></Link></Button><Button asChild variant="outline" className="rounded-full"><Link to="/tarifs">Consulter les offres</Link></Button></div>
      </section>

      <section className="bg-muted/20 py-16 md:py-20">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal><p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Nos principes</p><h2 className="mt-3 max-w-2xl text-3xl font-semibold md:text-4xl">Construire utile. Expliquer clairement. Améliorer avec méthode.</h2></Reveal>
          <div className="mt-9 grid gap-4 sm:grid-cols-2">{PILLARS.map((item, i) => <Reveal key={item.title} delay={i * 60} className="rounded-3xl border bg-card p-7"><item.icon className="h-6 w-6 text-primary" /><h3 className="mt-5 text-lg font-semibold">{item.title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{item.text}</p></Reveal>)}</div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">{PRINCIPLES.map(([title, text], i) => <Reveal key={title} delay={i * 50} className="flex gap-3 rounded-2xl border bg-background p-5"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" /><div><h3 className="font-semibold">{title}</h3><p className="mt-1 text-sm leading-6 text-muted-foreground">{text}</p></div></Reveal>)}</div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16 md:py-20">
        <Reveal><p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Une progression simple</p><h2 className="mt-3 text-3xl font-semibold md:text-4xl">De la découverte à l’usage quotidien.</h2></Reveal>
        <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{STEPS.map(([n, title, text], i) => <Reveal key={n} delay={i * 60} className="rounded-3xl border p-6"><span className="text-sm font-bold tracking-widest text-primary">{n}</span><h3 className="mt-5 text-lg font-semibold">{title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p></Reveal>)}</div>
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-16">
        <div className="grid overflow-hidden rounded-3xl border bg-muted/30 md:grid-cols-[1.1fr_.9fr]">
          <div className="p-8 md:p-12"><p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">ElooGo Live</p><h2 className="mt-3 text-3xl font-semibold">Faire de chaque demande client une conversation suivie.</h2><p className="mt-4 leading-7 text-muted-foreground">ElooGo Live réunit les conversations de chat et les échanges par e-mail dans une interface de suivi. Les équipes peuvent retrouver l’historique d’une demande et organiser leurs réponses, sans confondre cette assistance individuelle avec un service d’envoi massif de newsletters.</p><Button asChild variant="outline" className="mt-6 rounded-full"><Link to="/fonctionnalites">Découvrir ElooGo Live <ArrowRight className="ml-2 h-4 w-4" /></Link></Button></div>
          <div className="relative min-h-64"><img src={brandImage} alt="Univers visuel ElooGo" className="absolute inset-0 h-full w-full object-cover opacity-90" /><div className="absolute inset-0 bg-gradient-to-br from-primary/40 to-background/20" /><div className="absolute bottom-6 left-6 rounded-2xl border border-white/30 bg-background/90 p-4 shadow-xl backdrop-blur"><ShieldCheck className="h-6 w-6 text-primary" /><strong className="mt-2 block">La confiance par la transparence</strong><small className="text-muted-foreground">Des informations et engagements vérifiables.</small></div></div>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-5 pb-20">
        <Reveal><h2 className="text-3xl font-semibold md:text-4xl">Questions fréquentes</h2></Reveal>
        <div className="mt-7 divide-y rounded-2xl border px-6">{[
          ["À quelles entreprises s’adresse ElooGo ?", "ElooGo s’adresse aux organisations qui souhaitent structurer leur présence en ligne, leurs opérations et leurs échanges clients. Les fonctionnalités proposées varient selon le secteur pris en charge."],
          ["ElooGo est-il un logiciel unique pour tous les métiers ?", "La plateforme repose sur un environnement commun, avec des parcours et des outils qui peuvent différer selon l’activité. La page Secteurs présente les domaines actuellement couverts."],
          ["Où ElooGo est-il développé et piloté ?", "Le produit est développé et piloté depuis le Bénin. Les demandes provenant d’autres pays sont étudiées selon les modalités d’accompagnement réellement disponibles."],
          ["Comment découvrir la plateforme ?", "Vous pouvez consulter les fonctionnalités et les tarifs, créer un espace ou contacter l’équipe pour demander une présentation adaptée à votre activité."],
        ].map(([q, a]) => <details key={q} className="group py-5"><summary className="cursor-pointer list-none pr-6 font-semibold marker:hidden">{q}<span className="float-right text-primary transition group-open:rotate-45">＋</span></summary><p className="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground">{a}</p></details>)}</div>
      </section>
    </MarketingLayout>
  );
}

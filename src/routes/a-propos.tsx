import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Building2, Globe2, Layers3, MessageCircle, ShieldCheck, Sparkles } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";
import { Button } from "@/components/ui/button";
import productImage from "@/assets/hero-vitrelo.jpg";
import brandImage from "@/assets/bg-eloogo.jpg";

export const Route = createFileRoute("/a-propos")({
  head: () => ({
    meta: [
      { title: "À propos d’ElooGo — Une plateforme pensée pour les entreprises" },
      { name: "description", content: "Découvrez ElooGo, la plateforme SaaS qui réunit présence en ligne, outils métier et relation client dans un espace professionnel." },
      { property: "og:title", content: "À propos d’ElooGo" },
      { property: "og:description", content: "Une technologie utile, conçue pour accompagner les entreprises dans leur quotidien." },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/a-propos" }],
  }),
  component: Page,
});

const PILLARS = [
  { icon: Building2, title: "Pensé pour les entreprises", text: "ElooGo rassemble les outils essentiels à la présence numérique et à l’organisation quotidienne d’une activité." },
  { icon: Layers3, title: "Une plateforme, plusieurs métiers", text: "Des parcours adaptés à différents secteurs, avec des espaces de travail séparés pour chaque entreprise." },
  { icon: MessageCircle, title: "La relation client au centre", text: "ElooGo Live aide les entreprises à suivre leurs échanges clients depuis un point de contact organisé." },
];

function Page() {
  return (
    <MarketingLayout>
      <PageHero eyebrow="À PROPOS D’ELOOGO" title="La technologie doit simplifier le travail des entreprises." text="ElooGo est une plateforme numérique conçue pour aider les entreprises à structurer leur présence en ligne, leurs opérations et leurs échanges avec leurs clients." />
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-10 md:grid-cols-[1fr_1fr] md:py-16">
        <Reveal>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Notre raison d’être</p>
          <h2 className="mt-3 text-3xl font-semibold leading-tight md:text-4xl">Rendre les outils numériques plus accessibles et plus cohérents.</h2>
          <p className="mt-5 leading-7 text-muted-foreground">Une entreprise ne devrait pas devoir assembler seule une multitude de services pour présenter son activité, organiser son travail et répondre à ses clients. ElooGo réunit ces besoins dans un environnement unique, avec des fonctionnalités adaptées au métier de chaque organisation.</p>
          <p className="mt-4 leading-7 text-muted-foreground">Le produit est développé et piloté depuis le Bénin, avec une ambition d’ouverture à des entreprises de différents marchés. Notre approche privilégie la transparence sur les fonctionnalités disponibles, les conditions d’accompagnement et les limites encore en évolution.</p>
          <Button asChild className="mt-7 rounded-full"><Link to="/fonctionnalites">Découvrir la plateforme <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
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
      <section className="mx-auto max-w-6xl px-5 py-16">
        <Reveal><p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">Notre approche</p><h2 className="mt-3 max-w-2xl text-3xl font-semibold md:text-4xl">Construire utile. Expliquer clairement. Améliorer continuellement.</h2></Reveal>
        <div className="mt-9 grid gap-4 md:grid-cols-3">{PILLARS.map((item, i) => <Reveal key={item.title} delay={i * 70} className="rounded-3xl border bg-card p-7"><item.icon className="h-6 w-6 text-primary" /><h3 className="mt-5 text-lg font-semibold">{item.title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{item.text}</p></Reveal>)}</div>
      </section>
      <section className="mx-auto max-w-6xl px-5 pb-20">
        <div className="grid overflow-hidden rounded-3xl border bg-muted/30 md:grid-cols-[1.1fr_.9fr]">
          <div className="p-8 md:p-12"><p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">ElooGo Live</p><h2 className="mt-3 text-3xl font-semibold">Faire de chaque échange client une conversation suivie.</h2><p className="mt-4 leading-7 text-muted-foreground">ElooGo Live réunit une boîte de réception de conversations et des échanges par chat et e-mail. Les équipes peuvent suivre les demandes, garder leur contexte et mieux organiser leurs réponses.</p><Button asChild variant="outline" className="mt-6 rounded-full"><Link to="/fonctionnalites">Voir les fonctionnalités <ArrowRight className="ml-2 h-4 w-4" /></Link></Button></div>
          <div className="relative min-h-64"><img src={brandImage} alt="Univers visuel ElooGo" className="absolute inset-0 h-full w-full object-cover opacity-90" /><div className="absolute inset-0 bg-gradient-to-br from-primary/40 to-background/20" /><div className="absolute bottom-6 left-6 rounded-2xl border border-white/30 bg-background/90 p-4 shadow-xl backdrop-blur"><ShieldCheck className="h-6 w-6 text-primary" /><strong className="mt-2 block">La confiance par la transparence</strong><small className="text-muted-foreground">Des engagements vérifiables.</small></div></div>
        </div>
      </section>
    </MarketingLayout>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Globe2, Languages, MapPin, MessageCircle, Video } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/accompagnement-international")({
  head: () => ({
    meta: [
      { title: "Accompagnement international — ElooGo" },
      { name: "description", content: "Découvrez les langues et modalités d’accompagnement actuellement annoncées par ElooGo, sans promesse de présence locale fictive." },
      { property: "og:title", content: "Accompagnement international — ElooGo" },
      { property: "og:description", content: "Un accompagnement à distance transparent, coordonné depuis le Bénin." },
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/accompagnement-international" }],
  }),
  component: Page,
});

const MODES = [
  { icon: MessageCircle, title: "Échanges à distance", text: "Les demandes commerciales et d’assistance sont centralisées par e-mail et via les canaux de contact ElooGo." },
  { icon: Video, title: "Démonstrations sur rendez-vous", text: "Une présentation à distance peut être organisée après échange sur votre activité, votre besoin et votre disponibilité." },
  { icon: Globe2, title: "Projets hors du Bénin", text: "Les demandes internationales sont étudiées au cas par cas. Une intervention locale n’est proposée que si un partenaire réel est identifié et disponible." },
];

function Page() {
  return (
    <MarketingLayout>
      <PageHero eyebrow="ACCOMPAGNEMENT INTERNATIONAL" title="Une plateforme ouverte. Un accompagnement annoncé avec transparence." text="ElooGo est accessible en ligne. Notre accompagnement humain est coordonné depuis le Bénin ; les langues, pays et modalités annoncés ici correspondent à notre couverture actuelle." />
      <section className="mx-auto max-w-6xl px-5 py-10 md:py-14">
        <div className="grid gap-4 md:grid-cols-2">
          <Reveal className="rounded-3xl border bg-card p-7 md:p-9"><Languages className="h-7 w-7 text-primary" /><p className="mt-5 text-sm font-semibold uppercase tracking-[0.15em] text-primary">Langue d’accompagnement</p><h2 className="mt-2 text-3xl font-semibold">Français</h2><p className="mt-3 leading-7 text-muted-foreground">Le français est la langue de travail actuellement prise en charge pour les échanges commerciaux, les démonstrations et l’assistance. Une demande dans une autre langue peut être examinée, sans garantie de disponibilité d’un agent bilingue.</p></Reveal>
          <Reveal delay={80} className="rounded-3xl border bg-card p-7 md:p-9"><MapPin className="h-7 w-7 text-primary" /><p className="mt-5 text-sm font-semibold uppercase tracking-[0.15em] text-primary">Base opérationnelle</p><h2 className="mt-2 text-3xl font-semibold">Bénin</h2><p className="mt-3 leading-7 text-muted-foreground">Le pilotage et la coordination de l’accompagnement ElooGo sont assurés depuis le Bénin. Nous ne déclarons pas de bureaux ni d’équipes locales permanentes dans d’autres pays.</p></Reveal>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-5 py-10"><Reveal><h2 className="text-3xl font-semibold md:text-4xl">Comment nous accompagnons les entreprises</h2><p className="mt-3 max-w-2xl text-muted-foreground">La disponibilité est confirmée lors de la prise de rendez-vous, selon le projet et les ressources réellement mobilisables.</p></Reveal><div className="mt-8 grid gap-4 md:grid-cols-3">{MODES.map((item, i) => <Reveal key={item.title} delay={i * 70} className="rounded-3xl border p-7"><item.icon className="h-6 w-6 text-primary" /><h3 className="mt-5 text-lg font-semibold">{item.title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{item.text}</p></Reveal>)}</div></section>
      <section className="mx-auto max-w-6xl px-5 pb-20"><div className="rounded-3xl bg-primary p-8 text-primary-foreground md:p-12"><p className="text-sm font-semibold uppercase tracking-[0.15em] text-primary-foreground/70">Votre pays n’est pas indiqué ?</p><h2 className="mt-3 max-w-2xl text-3xl font-semibold md:text-4xl">Parlons de votre projet avant de confirmer le dispositif.</h2><p className="mt-4 max-w-2xl text-primary-foreground/75">Nous vous préciserons le canal de contact, la langue et les délais possibles avant tout engagement.</p><Button asChild variant="secondary" className="mt-7 rounded-full"><Link to="/contact">Demander un échange <ArrowRight className="ml-2 h-4 w-4" /></Link></Button></div></section>
    </MarketingLayout>
  );
}

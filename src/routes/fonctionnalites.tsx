import { createFileRoute } from "@tanstack/react-router";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";
import { PILLARS } from "@/components/marketing/content";

export const Route = createFileRoute("/fonctionnalites")({
  head: () => ({
    meta: [
      { title: "Fonctionnalités — Vitrelo" },
      { name: "description", content: "Site public, dashboard, RBAC, domaines, abonnements, CMS, SEO, analytics, audit et modules métier activables." },
      { property: "og:title", content: "Fonctionnalités — Vitrelo" },
      { property: "og:description", content: "Tout ce qu'il faut pour gérer la présence numérique d'une entreprise." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

const ARCH = ["Plateforme SaaS", "Entreprise (tenant)", "Site public", "Dashboard privé", "Modules métier", "Utilisateurs & permissions", "Abonnement", "Domaine", "Analytics", "Paramètres"];

function Page() {
  return (
    <MarketingLayout>
      <PageHero eyebrow="Fonctionnalités" title="Tout l'outillage d'une entreprise moderne." text="Chaque espace Vitrelo réunit un site, un dashboard et des modules métier, isolés et sécurisés, que vous activez selon vos besoins." />
      <section className="mx-auto max-w-6xl px-5 pb-10">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PILLARS.map((p, i) => (
            <Reveal key={p.title} delay={(i % 3) * 80} className="rounded-2xl border p-7 transition hover:-translate-y-1 hover:shadow-soft">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary text-primary-foreground"><p.icon className="h-5 w-5" /></span>
              <h3 className="mt-5 text-lg font-semibold">{p.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{p.text}</p>
            </Reveal>
          ))}
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-5 py-20">
        <Reveal><h2 className="text-3xl font-semibold md:text-4xl">Une architecture pensée pour durer.</h2>
          <p className="mt-3 max-w-2xl text-muted-foreground">Chaque entreprise dispose de son propre environnement complet, isolé des autres au niveau de la base de données.</p></Reveal>
        <div className="mt-10 flex flex-wrap gap-2">
          {ARCH.map((a, i) => (
            <Reveal key={a} delay={i * 50} className="flex items-center gap-2">
              <span className="rounded-full border px-4 py-2 font-mono text-xs">{a}</span>{i < ARCH.length - 1 && <span className="text-muted-foreground">→</span>}
            </Reveal>
          ))}
        </div>
      </section>
    </MarketingLayout>
  );
}

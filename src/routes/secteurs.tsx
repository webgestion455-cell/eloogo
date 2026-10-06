import { createFileRoute } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";
import { SECTOR_PAGES } from "@/components/marketing/content";

export const Route = createFileRoute("/secteurs")({
  head: () => ({
    meta: [
      { title: "Secteurs — Vitrelo" },
      { name: "description", content: "Restaurant, école, clinique, hôtel, BTP, commerce : des modules métier et des rôles adaptés à chaque secteur." },
      { property: "og:title", content: "Secteurs — Vitrelo" },
      { property: "og:description", content: "Un espace numérique adapté à chaque métier." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <MarketingLayout>
      <PageHero eyebrow="Secteurs" title="Un espace adapté à chaque métier." text="Chaque secteur reçoit ses propres modules, son tableau de bord, son modèle de site et ses rôles d'équipe." />
      <section className="mx-auto max-w-6xl space-y-4 px-5 pb-10">
        {SECTOR_PAGES.map((s, i) => (
          <Reveal key={s.name} delay={60} className="grid gap-6 rounded-3xl border p-7 md:grid-cols-[1fr_1.4fr] md:p-10">
            <div>
              <div className="flex items-center gap-3">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primary text-primary-foreground"><s.icon className="h-6 w-6" /></span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs ${s.status === "Disponible" ? "bg-success/15 text-success" : "bg-muted text-muted-foreground"}`}>{s.status}</span>
              </div>
              <h2 className="mt-6 text-3xl font-semibold">{s.name}</h2>
              <p className="mt-3 text-sm text-muted-foreground"><span className="font-medium text-foreground">Rôles :</span> {s.roles}</p>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2">
              {s.features.map((f) => <li key={f} className="flex gap-3 rounded-xl bg-muted/60 p-4 text-sm"><Check className="h-4 w-4 shrink-0" />{f}</li>)}
            </ul>
            <span className="sr-only">{i}</span>
          </Reveal>
        ))}
      </section>
    </MarketingLayout>
  );
}

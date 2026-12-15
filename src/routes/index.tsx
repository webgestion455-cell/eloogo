import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Check } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { MarketingLayout, Reveal } from "@/components/marketing/Chrome";
import { Hero3D } from "@/components/marketing/Hero3D";
import { PILLARS, SECTOR_PAGES } from "@/components/marketing/content";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ElooGo — L'infrastructure SaaS pour la présence numérique des entreprises" },
      { name: "description", content: "Créez en quelques minutes le site public, le dashboard, les outils métier, l'équipe et l'abonnement de votre entreprise. Multi-secteurs, multi-pays." },
      { property: "og:title", content: "ElooGo — Votre entreprise, entièrement en ligne" },
      { property: "og:description", content: "Site, dashboard, modules métier, équipe et domaine. Prêt en quelques minutes." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://eloogo.app/" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "ElooGo — Votre entreprise, entièrement en ligne" },
      { name: "twitter:description", content: "Site, dashboard, modules métier, équipe et domaine. Prêt en quelques minutes." },
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/" }],
  }),
  component: Home,
});

const STEPS = [
  ["01", "Créez votre compte", "Email ou Google, en 30 secondes."],
  ["02", "Choisissez votre secteur", "Restaurant, école, clinique, hôtel, BTP, commerce."],
  ["03", "Renseignez votre entreprise", "Pays, téléphone, adresse auto-complétée."],
  ["04", "C'est en ligne", "Site public, dashboard et outils sont prêts."],
];

function Home() {
  // Recover InvesTrade OAuth returns if the provider falls back to the ElooGo homepage.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const marker = document.cookie.split("; ").some((part) => part === "eloogo_investrade_oauth=1");
    const params = new URLSearchParams(window.location.search);
    const hasPkceCode = Boolean(params.get("code"));
    const hasQueryError = Boolean(params.get("error") || params.get("error_description"));
    const hasHashResponse = /(?:^|[&#])(?:access_token|refresh_token|error)=/.test(window.location.hash);
    if (!marker || (!hasPkceCode && !hasQueryError && !hasHashResponse)) return;
    // Supabase PKCE returns ?code=... while implicit/provider errors can arrive
    // in the hash or query. Forward the complete callback to the dedicated
    // InvesTrade client so it can exchange the code using its own verifier.
    document.cookie = "eloogo_investrade_oauth=; Domain=.eloogo.app; Path=/; Max-Age=0; SameSite=Lax; Secure";
    window.location.replace("/investrade" + window.location.search + window.location.hash);
  }, []);

  return (
    <MarketingLayout>
      <section className="relative overflow-hidden">
        <div className="bg-aurora" />
        <div className="bg-grid absolute inset-0" />
        <div className="relative mx-auto max-w-6xl px-5 pb-24 pt-16 text-center md:pt-24">
          <Link to="/secteurs" className="animate-rise inline-flex items-center gap-2 rounded-full border bg-background px-3 py-1 text-xs text-muted-foreground hover:text-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-success" /> Multi-secteurs · Multi-pays · Multi-devises <ArrowRight className="h-3 w-3" />
          </Link>
          <h1 className="text-gradient animate-rise mx-auto mt-6 max-w-4xl text-5xl font-semibold leading-[1.02] md:text-7xl">Votre entreprise, entièrement en ligne.</h1>
          <p className="animate-rise mx-auto mt-6 max-w-2xl text-lg text-muted-foreground md:text-xl">
            ElooGo crée en quelques minutes le site public, le dashboard, les outils métier, l'équipe et l'abonnement de votre entreprise — dans un espace isolé et sécurisé.
          </p>
          <div className="animate-rise mt-9 flex flex-wrap justify-center gap-3">
            <Button asChild size="lg" className="rounded-full px-6"><Link to="/auth" search={{ mode: "signup" }}>Commencer gratuitement <ArrowRight className="ml-1 h-4 w-4" /></Link></Button>
            <Button asChild size="lg" variant="outline" className="rounded-full px-6"><Link to="/fonctionnalites">Découvrir la plateforme</Link></Button>
          </div>
          <Hero3D />
        </div>
      </section>

      <section className="overflow-hidden border-y py-6">
        <div className="animate-marquee flex w-max gap-12 whitespace-nowrap text-sm text-muted-foreground">
          {[...Array(2)].flatMap((_, k) => ["Site public", "Dashboard", "RBAC", "Domaines", "Abonnements", "CMS", "SEO", "Analytics", "Audit", "Notifications", "i18n", "Modules métier"].map((w) => <span key={w + k} className="font-mono uppercase tracking-widest">{w}</span>))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-24">
        <Reveal className="max-w-2xl">
          <p className="text-sm font-medium text-muted-foreground">La plateforme</p>
          <h2 className="mt-3 text-4xl font-semibold md:text-5xl">Une infrastructure, pas un simple générateur de sites.</h2>
        </Reveal>
        <div className="mt-14 grid gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {PILLARS.slice(0, 6).map((p, i) => (
            <Reveal key={p.title} delay={i * 60} className="group bg-background p-7 transition hover:bg-muted/50">
              <p.icon className="h-5 w-5 transition group-hover:scale-110" />
              <h3 className="mt-5 text-lg font-semibold">{p.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{p.text}</p>
            </Reveal>
          ))}
        </div>
        <div className="mt-8 text-center"><Button asChild variant="link"><Link to="/fonctionnalites">Voir toutes les fonctionnalités <ArrowRight className="ml-1 h-4 w-4" /></Link></Button></div>
      </section>

      <section className="bg-primary py-24 text-primary-foreground">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal><h2 className="max-w-xl text-4xl font-semibold md:text-5xl">En ligne en quatre étapes.</h2></Reveal>
          <div className="mt-14 grid gap-6 md:grid-cols-4">
            {STEPS.map(([n, t, d], i) => (
              <Reveal key={n} delay={i * 100} className="rounded-2xl border border-primary-foreground/15 p-6">
                <p className="font-mono text-sm text-primary-foreground/50">{n}</p>
                <p className="mt-6 text-lg font-semibold">{t}</p>
                <p className="mt-2 text-sm text-primary-foreground/60">{d}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-24">
        <Reveal className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="max-w-xl text-4xl font-semibold md:text-5xl">Un espace taillé pour chaque métier.</h2>
          <Button asChild variant="outline" className="rounded-full"><Link to="/secteurs">Tous les secteurs</Link></Button>
        </Reveal>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SECTOR_PAGES.slice(0, 6).map((s, i) => (
            <Reveal key={s.name} delay={i * 60} className="rounded-2xl border p-6 transition hover:-translate-y-1 hover:shadow-soft">
              <div className="flex items-center justify-between">
                <s.icon className="h-6 w-6" />
                <span className={`rounded-full px-2.5 py-0.5 text-xs ${s.status === "Disponible" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{s.status}</span>
              </div>
              <p className="mt-6 text-lg font-semibold">{s.name}</p>
              <ul className="mt-3 space-y-1.5 text-sm text-muted-foreground">
                {s.features.slice(0, 3).map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />{f}</li>)}
              </ul>
            </Reveal>
          ))}
        </div>
      </section>
    </MarketingLayout>
  );
}

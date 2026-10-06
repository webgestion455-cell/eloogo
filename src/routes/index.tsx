import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Globe, LayoutDashboard, Bike, ShieldCheck, Users, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Logo";
import { SECTORS } from "@/modules/registry";
import hero from "@/assets/hero-vitrelo.jpg";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Vitrelo — Site, dashboard et outils métier pour votre entreprise" },
      { name: "description", content: "Créez en quelques minutes l'espace numérique complet de votre entreprise : site public, commandes, livraison suivie en temps réel, équipe et rôles." },
      { property: "og:title", content: "Vitrelo — L'espace numérique de votre entreprise" },
      { property: "og:description", content: "Site public, dashboard, livraison suivie en temps réel, équipe et rôles. Prêt en quelques minutes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const FEATURES = [
  { icon: Globe, title: "Site public prêt", text: "Un site professionnel généré selon votre secteur, modifiable sans code, avec SEO intégré." },
  { icon: LayoutDashboard, title: "Dashboard métier", text: "Commandes, réservations, clients, chiffres clés : tout ce dont votre activité a besoin." },
  { icon: Bike, title: "Livraison suivie en direct", text: "Vos clients voient le livreur avancer sur la carte, du restaurant jusqu'à leur porte." },
  { icon: Users, title: "Équipe et rôles", text: "Caissiers, serveurs, cuisine, livreurs : chacun accède uniquement à ce qui le concerne." },
  { icon: ShieldCheck, title: "Isolation et sécurité", text: "Chaque entreprise est isolée. Chaque action sensible est vérifiée et journalisée." },
  { icon: Sparkles, title: "Brouillon puis publication", text: "Modifiez tranquillement : rien ne change en ligne tant que vous n'avez pas publié." },
];

const PLANS = [
  { name: "Essentiel", price: "0 €", items: ["Adresse vitrelo/votre-nom", "Site + commandes en ligne", "2 utilisateurs"] },
  { name: "Pro", price: "19 €", items: ["Tout Essentiel", "Livraison suivie en temps réel", "Domaine personnalisé", "10 utilisateurs"], featured: true },
  { name: "Business", price: "49 €", items: ["Tout Pro", "Sans mention Vitrelo", "50 utilisateurs", "Support prioritaire"] },
];

function Landing() {
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <nav className="flex items-center gap-2">
          <Button asChild variant="ghost"><Link to="/auth">Se connecter</Link></Button>
          <Button asChild><Link to="/auth" search={{ mode: "signup" }}>Créer mon espace</Link></Button>
        </nav>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-6 md:grid-cols-2 md:pt-12">
        <div className="animate-rise">
          <span className="inline-flex rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">Plateforme multi-secteurs</span>
          <h1 className="mt-5 text-4xl font-semibold leading-[1.05] text-foreground md:text-6xl">L'espace numérique complet de votre entreprise.</h1>
          <p className="mt-5 max-w-lg text-lg text-muted-foreground">Site public, dashboard, commandes, livraison suivie en direct, équipe et rôles. Prêt en quelques minutes, adapté à votre métier.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg"><Link to="/auth" search={{ mode: "signup" }}>Créer mon espace gratuitement</Link></Button>
            <Button asChild size="lg" variant="outline"><a href="#tarifs">Voir les tarifs</a></Button>
          </div>
        </div>
        <div className="relative">
          <img src={hero} alt="Restauratrice utilisant Vitrelo sur sa tablette" width={1600} height={1104} className="aspect-[4/3] w-full rounded-2xl object-cover shadow-soft" />
          <div className="absolute -bottom-5 left-5 rounded-xl border bg-card p-4 shadow-soft">
            <p className="text-xs text-muted-foreground">Commande #1042</p>
            <p className="font-semibold text-foreground">Livreur à 4 min</p>
          </div>
        </div>
      </section>

      <section className="border-y bg-card py-16">
        <div className="mx-auto max-w-6xl px-5">
          <h2 className="text-3xl font-semibold text-foreground">Tout ce qu'il faut, rien à assembler.</h2>
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-xl border bg-background p-6">
                <f.icon className="h-6 w-6 text-primary" />
                <h3 className="mt-4 text-lg font-semibold text-foreground">{f.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="text-3xl font-semibold text-foreground">Un espace taillé pour votre secteur</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SECTORS.map((s) => (
            <div key={s.id} className="flex items-start justify-between rounded-xl border bg-card p-5">
              <div>
                <p className="font-semibold text-foreground">{s.name}</p>
                <p className="text-sm text-muted-foreground">{s.desc}</p>
              </div>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${s.available ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{s.available ? "Disponible" : "Bientôt"}</span>
            </div>
          ))}
        </div>
      </section>

      <section id="tarifs" className="bg-hero py-16 text-primary-foreground">
        <div className="mx-auto max-w-6xl px-5">
          <h2 className="text-3xl font-semibold">Tarifs simples</h2>
          <p className="mt-2 text-primary-foreground/80">14 jours d'essai sur les plans payants. Prix mensuels HT.</p>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {PLANS.map((p) => (
              <div key={p.name} className={`rounded-2xl p-6 ${p.featured ? "bg-card text-card-foreground" : "border border-primary-foreground/20"}`}>
                <p className="font-semibold">{p.name}</p>
                <p className="mt-2 font-display text-4xl font-semibold">{p.price}<span className="text-base font-normal opacity-70">/mois</span></p>
                <ul className="mt-6 space-y-2 text-sm">
                  {p.items.map((i) => <li key={i} className="flex gap-2"><Check className="h-4 w-4 shrink-0" />{i}</li>)}
                </ul>
                <Button asChild className="mt-6 w-full" variant={p.featured ? "default" : "secondary"}><Link to="/auth" search={{ mode: "signup" }}>Commencer</Link></Button>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-muted-foreground">
        <Logo />
        <p>© {new Date().getFullYear()} Vitrelo</p>
      </footer>
    </div>
  );
}

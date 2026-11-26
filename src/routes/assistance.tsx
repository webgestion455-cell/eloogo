import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, CreditCard, LifeBuoy, MessageCircle, PackageSearch, ShieldCheck, Sparkles, Users } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/assistance")({
  head: () => ({ meta: [
    { title: "Centre d’assistance — ElooGo" },
    { name: "description", content: "Trouvez une réponse, consultez les guides ElooGo ou contactez notre équipe d’assistance." },
    { name: "robots", content: "index,follow" },
  ] }),
  component: Page,
});

const TOPICS = [
  { icon: Users, title: "Compte et accès", text: "Inscription, connexion, équipe, rôles et récupération de compte.", links: [{ to: "/auth", label: "Accéder à mon compte" }, { to: "/reset-password", label: "Réinitialiser le mot de passe" }] },
  { icon: PackageSearch, title: "Sites et modules métier", text: "Catalogue, commandes, réservations, dossiers et visibilité du site public.", links: [{ to: "/secteurs", label: "Explorer les secteurs" }, { to: "/fonctionnalites", label: "Voir les fonctionnalités" }] },
  { icon: CreditCard, title: "Tarifs et paiements", text: "Offres, abonnements et configuration des moyens de paiement.", links: [{ to: "/tarifs", label: "Consulter les tarifs" }] },
  { icon: ShieldCheck, title: "Sécurité et données", text: "Protection des espaces, confidentialité et gestion de vos données.", links: [{ to: "/securite", label: "Sécurité ElooGo" }, { to: "/trust", label: "Trust Center" }, { to: "/status", label: "État des services" }, { to: "/privacy", label: "Confidentialité" }] },
] as const;

function Page() {
  return <MarketingLayout>
    <PageHero eyebrow="Centre d’assistance" title="L’aide qu’il vous faut, sans détour." text="Trouvez rapidement le bon guide, posez votre question à l’assistant ElooGo ou contactez notre équipe." />
    <section className="mx-auto grid max-w-6xl gap-4 px-5 pb-8 sm:grid-cols-2 lg:grid-cols-4">
      {TOPICS.map((item, i) => <Reveal key={item.title} delay={i * 50} className="flex flex-col rounded-2xl border bg-card p-6 transition hover:-translate-y-1 hover:shadow-soft">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary"><item.icon className="h-5 w-5" /></span>
        <h2 className="mt-5 text-lg font-semibold">{item.title}</h2>
        <p className="mt-2 flex-1 text-sm leading-6 text-muted-foreground">{item.text}</p>
        <div className="mt-5 space-y-2">{item.links.map((link) => <Link key={link.to} to={link.to} className="flex items-center justify-between gap-2 text-sm font-medium text-primary hover:underline">{link.label}<ArrowRight className="h-4 w-4 shrink-0" /></Link>)}</div>
      </Reveal>)}
    </section>
    <section className="mx-auto max-w-6xl px-5 pb-20 pt-8">
      <div className="grid gap-4 md:grid-cols-2">
        <Reveal className="flex h-full flex-col rounded-2xl border bg-card p-5 transition-colors hover:border-primary/30 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Sparkles className="h-5 w-5" /></span>
            <div className="min-w-0"><h2 className="text-lg font-semibold">Besoin d’une réponse rapide ?</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">L’assistant ElooGo vous permet de démarrer une discussion et de transmettre votre demande à notre équipe.</p></div>
          </div>
          <Button type="button" onClick={() => window.dispatchEvent(new CustomEvent("eloogo:open-assistant"))} className="mt-5 min-h-11 w-full rounded-xl sm:mt-auto sm:w-auto"><MessageCircle className="mr-2 h-4 w-4" />Ouvrir l’assistant</Button>
        </Reveal>
        <Reveal delay={70} className="flex h-full flex-col rounded-2xl border bg-card p-5 transition-colors hover:border-primary/30 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-muted text-foreground"><LifeBuoy className="h-5 w-5" /></span>
            <div className="min-w-0"><h2 className="text-lg font-semibold">Parler à notre équipe</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">Pour une demande nécessitant un suivi humain, contactez l’assistance et précisez l’espace concerné. Ne transmettez jamais votre mot de passe.</p></div>
          </div>
          <Button asChild variant="outline" className="mt-5 min-h-11 w-full rounded-xl sm:mt-auto sm:w-auto"><Link to="/contact">Contacter l’assistance <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
        </Reveal>
      </div>
    </section>
  </MarketingLayout>;
}

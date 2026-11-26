import { createFileRoute } from "@tanstack/react-router";
import { Lock, Database, KeyRound, ScrollText, ShieldAlert, UserCheck } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";

export const Route = createFileRoute("/securite")({
  head: () => ({
    meta: [
      { title: "Sécurité — ElooGo" },
      { name: "description", content: "Isolation multi-tenant, permissions vérifiées côté serveur, journal d'audit, vérification email et protection contre la force brute." },
      { property: "og:title", content: "Sécurité — ElooGo" },
      { property: "og:description", content: "Comment ElooGo protège les données de chaque entreprise." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

const ITEMS = [
  { icon: Database, t: "Isolation par entreprise", d: "Des règles d'accès au niveau de la base de données empêchent toute lecture entre entreprises." },
  { icon: KeyRound, t: "Permissions côté serveur", d: "Chaque action sensible vérifie le rôle et la permission de l'utilisateur sur le serveur." },
  { icon: ScrollText, t: "Journal d'audit", d: "Connexions, changements de rôle, suppressions et exports sont enregistrés. Chaque entreprise ne voit que ses journaux." },
  { icon: UserCheck, t: "Comptes vérifiés", d: "Vérification email, réinitialisation sécurisée, déconnexion de tous les appareils." },
  { icon: ShieldAlert, t: "Protection des connexions", d: "Limitation des tentatives et messages d'erreur neutres qui ne révèlent jamais si un email existe." },
  { icon: Lock, t: "Paiements confiés aux prestataires", d: "Les paiements en ligne sont présentés uniquement lorsqu’un prestataire est configuré et activé dans le parcours concerné. La disponibilité varie selon la région et les options réellement activées. ElooGo conserve les références et statuts nécessaires au suivi, sans stocker les numéros complets de carte bancaire." },
];

function Page() {
  return (
    <MarketingLayout>
      <PageHero eyebrow="Sécurité" title="La confiance, intégrée dès la conception." text="Vos données et celles de vos clients sont protégées à chaque niveau de la plateforme." />
      <section className="mx-auto grid max-w-6xl gap-4 px-5 sm:grid-cols-2 lg:grid-cols-3">
        {ITEMS.map((x, i) => (
          <Reveal key={x.t} delay={(i % 3) * 80} className="rounded-2xl border p-7">
            <x.icon className="h-6 w-6" />
            <h3 className="mt-5 text-lg font-semibold">{x.t}</h3>
            <p className="mt-2 text-sm text-muted-foreground">{x.d}</p>
          </Reveal>
        ))}
      </section>
    </MarketingLayout>
  );
}

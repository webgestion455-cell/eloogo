import { createFileRoute, Link } from "@tanstack/react-router";
import { Database, KeyRound, LockKeyhole, ShieldCheck, Users, HardDrive, Activity, Mail, UserRoundCheck } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";

export const Route = createFileRoute("/trust")({
  head: () => ({
    meta: [
      { title: "Trust Center — Sécurité et confiance | ElooGo" },
      { name: "description", content: "Mesures de sécurité, protection des données, contrôle des accès et transparence opérationnelle d’ElooGo." },
      { property: "og:title", content: "Trust Center — ElooGo" },
      { property: "og:description", content: "Nos engagements et l’état vérifiable de nos mesures de confiance." },
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/trust" }],
  }),
  component: Page,
});

function StatusBadge({ state, children }: { state: "implemented" | "review"; children: string }) {
  const good = state === "implemented";
  return (
    <span className="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold">
      <svg viewBox="0 0 20 20" className="h-4 w-4" role="img" aria-label={good ? "Mesure implémentée" : "Vérification en cours"}>
        <circle cx="10" cy="10" r="9" fill={good ? "#15803d" : "#a16207"} opacity=".14" />
        {good ? <path d="m5.5 10 3 3 6-6" fill="none" stroke="#15803d" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /> : <path d="M10 5.5v5m0 3h.01" fill="none" stroke="#a16207" strokeWidth="2" strokeLinecap="round" />}
      </svg>
      {children}
    </span>
  );
}

const CONTROLS = [
  { icon: UserRoundCheck, title: "Authentification et récupération", state: "implemented" as const, text: "Les comptes utilisent l’authentification Supabase. Les parcours ElooGo incluent la vérification par code à usage limité, la réinitialisation par OTP et des contrôles de sécurité supplémentaires selon le rôle." },
  { icon: KeyRound, title: "Permissions et accès", state: "implemented" as const, text: "Les actions sensibles sont contrôlées côté serveur. Les permissions sont liées à l’entreprise et au rôle de l’utilisateur ; l’interface seule ne constitue pas une barrière d’autorisation." },
  { icon: Database, title: "Séparation des entreprises", state: "implemented" as const, text: "Les règles de sécurité au niveau des lignes (RLS) et les contrôles serveur limitent l’accès aux données au périmètre autorisé de chaque entreprise." },
  { icon: LockKeyhole, title: "Chiffrement des échanges", state: "implemented" as const, text: "Les accès publics à ElooGo utilisent HTTPS. Les échanges entre le navigateur et les services sont protégés par TLS lorsque les services concernés sont appelés via leurs points d’accès sécurisés." },
  { icon: ShieldCheck, title: "Journalisation et protection", state: "implemented" as const, text: "Des journaux d’audit, des limites de tentatives et des contrôles anti-abus sont présents pour les opérations sensibles. Les droits de consultation des journaux sont eux-mêmes restreints." },
  { icon: LockKeyhole, title: "Chiffrement au repos", state: "review" as const, text: "Les données sont hébergées par Supabase. La configuration précise du chiffrement au repos, de la gestion des clés et des garanties contractuelles doit encore être vérifiée ; ElooGo ne revendique pas ici de contrôle cryptographique indépendant." },
  { icon: HardDrive, title: "Sauvegardes et restauration", state: "review" as const, text: "Les modalités exactes de sauvegarde, la fréquence, les objectifs RPO/RTO et les exercices de restauration doivent être confirmés avec la configuration et le contrat d’hébergement avant toute promesse publique." },
  { icon: Activity, title: "Disponibilité et incidents", state: "review" as const, text: "Les journaux d’exploitation sont disponibles, mais un dispositif public de surveillance indépendante, des historiques de disponibilité et des rapports d’incident formalisés restent à mettre en place." },
  { icon: Mail, title: "Notifications et prestataires", state: "implemented" as const, text: "Les e-mails transactionnels utilisent un relais priorisé entre Brevo, Gmail et Sendpository. Les prestataires de paiement ne sont proposés que lorsque leur configuration et leur activation le permettent." },
];

function Page() {
  return (
    <MarketingLayout>
      <PageHero eyebrow="Trust Center" title="La confiance se construit avec des preuves." text="Découvrez les contrôles de sécurité présents dans ElooGo, les pratiques de protection des données et les points qui nécessitent encore une validation opérationnelle." />
      <section className="mx-auto max-w-6xl px-5 py-10">
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-5">
          <StatusBadge state="implemented">Contrôles présents dans le produit</StatusBadge>
          <StatusBadge state="review">Vérification ou formalisation en cours</StatusBadge>
          <p className="w-full text-xs leading-5 text-muted-foreground">Ces indicateurs décrivent l’état des contrôles documentés dans le code et la configuration examinés. Ils ne constituent ni une certification indépendante ni une garantie d’absence d’incident.</p>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {CONTROLS.map((item, i) => (
            <Reveal key={item.title} delay={(i % 2) * 70} className="rounded-2xl border bg-card p-6">
              <div className="flex items-start justify-between gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary"><item.icon className="h-5 w-5" /></span>
                <StatusBadge state={item.state}>{item.state === "implemented" ? "Implémenté" : "À confirmer"}</StatusBadge>
              </div>
              <h2 className="mt-5 text-lg font-semibold">{item.title}</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.text}</p>
            </Reveal>
          ))}
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-5 pb-16">
        <div className="rounded-3xl border p-6 sm:p-8">
          <h2 className="text-xl font-semibold">Prestataires techniques</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">L’infrastructure s’appuie notamment sur Cloudflare pour les services réseau et l’exécution du Worker, Supabase pour l’authentification, la base de données et le stockage, et Brevo, Gmail ou Sendpository pour le transport des e-mails selon le relais disponible. FedaPay et PayPal ne sont utilisés que dans les parcours activés. KkiaPay n’est pas actuellement confirmé comme une intégration opérationnelle du projet.</p>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">ElooGo ne revendique pas de certification ISO 27001, SOC 2 ou d’audit externe qui n’aurait pas été vérifié. Les éléments techniques peuvent évoluer ; les engagements contractuels et les durées de conservation sont décrits dans les <Link to="/privacy" className="underline underline-offset-4">informations de confidentialité</Link>.</p>
          <p className="mt-4 text-sm">Pour une demande d’accès ou de suppression de données, consultez la <Link to="/data-deletion" className="font-semibold text-primary underline underline-offset-4">procédure de suppression des données</Link>.</p>
          <p className="mt-4 text-sm">Signaler un problème de sécurité : <a className="font-semibold text-primary underline underline-offset-4" href="mailto:contact@eloogo.app">contact@eloogo.app</a>.</p>
        </div>
      </section>
    </MarketingLayout>
  );
}

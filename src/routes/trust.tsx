import { createFileRoute, Link } from "@tanstack/react-router";
import { Activity, Database, KeyRound, LockKeyhole, ShieldCheck, UserRoundCheck } from "lucide-react";
import { MarketingLayout, PageHero, Reveal } from "@/components/marketing/Chrome";

export const Route = createFileRoute("/trust")({
  head: () => ({
    meta: [
      { title: "Trust Center — Sécurité et confiance | ElooGo" },
      { name: "description", content: "Découvrez les contrôles de sécurité et les mesures de protection intégrés à ElooGo." },
      { property: "og:title", content: "Trust Center — ElooGo" },
      { property: "og:description", content: "Des contrôles de sécurité concrets et une information transparente." },
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/trust" }],
  }),
  component: Page,
});

const CONTROLS = [
  { icon: UserRoundCheck, title: "Authentification sécurisée", text: "Les comptes sont gérés par Supabase Auth. Les parcours sensibles intègrent des vérifications par code à usage limité et des mécanismes MFA selon le rôle et le niveau d’accès." },
  { icon: KeyRound, title: "Contrôle des autorisations", text: "Les opérations sensibles sont autorisées côté serveur. Les droits sont vérifiés selon l’utilisateur, son rôle et l’entreprise concernée : masquer une action dans l’interface ne remplace jamais un contrôle d’accès." },
  { icon: Database, title: "Isolation des espaces", text: "Les politiques Row Level Security (RLS) et les vérifications côté serveur cloisonnent les données de chaque entreprise et limitent leur accès aux personnes autorisées." },
  { icon: LockKeyhole, title: "Connexions HTTPS", text: "Les points d’accès publics d’ElooGo sont servis en HTTPS. Les échanges avec les services connectés utilisent leurs endpoints sécurisés." },
  { icon: ShieldCheck, title: "Journalisation et traçabilité", text: "Les actions sensibles disposent de mécanismes de journalisation et d’audit. L’accès aux données internes et aux journaux est lui-même soumis à des règles d’autorisation." },
  { icon: Activity, title: "Prévention des abus", text: "Des limites de tentatives, des contrôles anti-automatisation et des protections contre les messages frauduleux contribuent à réduire les usages abusifs de la plateforme." },
];

const CONTROL_BADGES = ["HTTPS", "OTP / MFA", "RLS", "Accès contrôlés", "Journalisation", "Anti-abus"];

function Page() {
  return (
    <MarketingLayout>
      <PageHero eyebrow="Trust Center" title="La confiance se construit avec des contrôles concrets." text="ElooGo intègre des mécanismes de protection à ses accès, à ses espaces de travail et à ses opérations sensibles." />
      <section className="mx-auto max-w-6xl px-5 py-10">
        <div className="rounded-3xl border bg-card p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-600/25 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-4 w-4" /> Contrôles de sécurité intégrés
            </span>
            <span className="text-xs text-muted-foreground">Contrôles techniques documentés dans le produit</span>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {CONTROL_BADGES.map((label) => (
              <span key={label} className="inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-2 text-xs font-medium">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> {label}
              </span>
            ))}
          </div>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {CONTROLS.map((item, i) => (
            <Reveal key={item.title} delay={(i % 2) * 60} className="rounded-2xl border bg-card p-6 transition-colors hover:border-primary/30">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary"><item.icon className="h-5 w-5" /></span>
              <h2 className="mt-5 text-lg font-semibold">{item.title}</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.text}</p>
            </Reveal>
          ))}
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-5 pb-16">
        <div className="rounded-3xl border bg-card p-6 sm:p-8">
          <h2 className="text-xl font-semibold">Infrastructure et prestataires</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">ElooGo s’appuie sur Cloudflare pour ses services réseau et l’exécution du Worker, ainsi que sur Supabase pour l’authentification, la base de données et le stockage. Le transport des e-mails est assuré par les relais configurés pour la plateforme. Les moyens de paiement sont proposés selon leur activation effective.</p>
          <div className="mt-6 rounded-2xl bg-muted/50 p-4">
            <h3 className="text-sm font-semibold">Certifications et attestations</h3>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">Les badges présentés sur cette page décrivent des contrôles techniques internes. ElooGo ne présente pas les référentiels ISO 27001, ISO 27701 ou SOC 2 comme des certifications acquises en l’absence d’une attestation indépendante vérifiable. Toute certification obtenue sera publiée avec son périmètre et sa preuve.</p>
          </div>
          <p className="mt-5 text-sm leading-6 text-muted-foreground">Les informations relatives aux données personnelles, à leur utilisation et aux demandes de suppression figurent dans notre <Link to="/privacy" className="font-semibold text-primary underline underline-offset-4">politique de confidentialité</Link> et notre <Link to="/data-deletion" className="font-semibold text-primary underline underline-offset-4">procédure de suppression des données</Link>.</p>
          <p className="mt-4 text-sm">Signaler un problème de sécurité : <a className="font-semibold text-primary underline underline-offset-4" href="mailto:contact@eloogo.app">contact@eloogo.app</a>.</p>
        </div>
      </section>
    </MarketingLayout>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Activity, BriefcaseBusiness, Building2, FileText, Headset, LoaderCircle, Wallet, Globe, Wrench, Copy, Mail, MessageCircle } from "lucide-react";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { PlatformNotificationBell } from "@/components/notifications/PlatformNotificationBell";
import { SupportAgentProfile } from "@/components/support/SupportAgentProfile";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/staff")({
  head: () => ({ meta: [{ title: "Espace équipe — ElooGo" }, { name: "description", content: "Espace de travail sécurisé des collaborateurs ElooGo." }] }),
  component: PlatformStaffWorkspace,
});

type StaffProfile = { department: "support" | "recruitment" | "finance" | "operations" | "product"; permissions: string[]; active: boolean };
type StaffSummary = {
  department: string;
  permissions: string[];
  open_invoices?: number;
  unpaid_by_currency?: Record<string, number>;
  pending_payouts?: number;
  pending_payouts_by_currency?: Record<string, number>;
  total_tenants?: number;
  active_tenants?: number;
  published_sites?: number;
  open_support?: number;
  new_applications?: number;
};
const DEPT: Record<StaffProfile["department"], { title: string; description: string; icon: typeof Activity }> = {
  support: { title: "Support entreprises", description: "Répondez aux entreprises et suivez les conversations qui vous sont attribuées.", icon: Headset },
  recruitment: { title: "Recrutement & partenariats", description: "Examinez les candidatures et les demandes de partenariat.", icon: BriefcaseBusiness },
  finance: { title: "Finance — lecture seule", description: "Suivez les volumes financiers agrégés, sans accès aux données nominatives ni aux réglages de paiement.", icon: Wallet },
  operations: { title: "Opérations plateforme", description: "Suivez les indicateurs opérationnels de la plateforme sans accéder aux données privées des entreprises.", icon: Activity },
  product: { title: "Technique & produit", description: "Diagnostiquez les incidents techniques et accompagnez les équipes sur les dossiers qui nécessitent une expertise produit.", icon: Wrench },
};
function StatCard({ label, value, icon: Icon }: { label: string; value: string | number; icon: typeof Activity }) {
  return <article className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5"><div className="flex items-center justify-between gap-3"><p className="text-sm text-muted-foreground">{label}</p><Icon className="h-4 w-4 shrink-0 text-primary" /></div><p className="mt-3 text-2xl font-semibold tracking-tight">{value}</p></article>;
}
function currencySummary(values: Record<string, number> | undefined) {
  if (!values || !Object.keys(values).length) return "Aucun montant en attente";
  return Object.entries(values).map(([currency, amount]) => formatMoney(Number(amount), currency)).join(" · ");
}


const LIVE_OUTREACH = {
  restaurant: { label: "Restaurants, cafés et traiteurs", subject: "Mieux suivre les demandes de vos clients", email: "Bonjour [Prénom],\\n\\nJe vous contacte au nom d’ElooGo. Nous développons ElooGo Live, un outil qui aide les entreprises à regrouper et suivre les conversations avec leurs clients depuis une boîte de réception organisée.\\n\\nPour un restaurant, cela peut faciliter le suivi des questions sur le menu, les horaires, les réservations et les demandes reçues depuis le site.\\n\\nSeriez-vous disponible pour une démonstration de 15 minutes afin de voir si cela correspond à votre fonctionnement actuel ?\\n\\nBien cordialement,\\n[Agent] — Équipe ElooGo\\ncontact@eloogo.app", whatsapp: "Bonjour [Prénom], je suis [Agent] de l’équipe ElooGo. Nous proposons ElooGo Live pour aider les restaurants à mieux suivre les questions et demandes de leurs clients. Puis-je vous envoyer une courte présentation ou convenir d’une démonstration de 15 minutes ?" },
  commerce: { label: "Commerce et boutiques", subject: "Centraliser les questions clients de votre boutique", email: "Bonjour [Prénom],\\n\\nLes clients d’une boutique posent souvent des questions sur les produits, la disponibilité, les livraisons et les commandes. ElooGo Live permet de suivre ces échanges dans une boîte de réception dédiée plutôt que de les laisser se disperser.\\n\\nJe peux vous présenter le fonctionnement et vérifier avec vous si l’outil correspond à votre organisation.\\n\\nQuel créneau vous conviendrait pour un échange de 15 minutes ?\\n\\nBien cordialement,\\n[Agent] — Équipe ElooGo\\ncontact@eloogo.app", whatsapp: "Bonjour [Prénom], ici [Agent] de l’équipe ElooGo. ElooGo Live aide les boutiques à organiser les conversations autour des produits, commandes et livraisons. Souhaitez-vous découvrir une démonstration courte ?" },
  school: { label: "Écoles et centres de formation", subject: "Organiser les demandes d’information de votre établissement", email: "Bonjour [Prénom],\\n\\nElooGo Live peut aider un établissement à organiser les demandes reçues des parents, élèves et personnes intéressées par ses formations. L’objectif est de garder le fil des échanges et de faciliter le suivi des réponses. La solution ne remplace pas votre logiciel de gestion scolaire.\\n\\nAccepteriez-vous une démonstration de 15 minutes centrée sur les demandes d’information et le suivi des contacts ?\\n\\nBien cordialement,\\n[Agent] — Équipe ElooGo\\ncontact@eloogo.app", whatsapp: "Bonjour [Prénom], je vous écris de la part d’ElooGo. Nous aimerions vous présenter ElooGo Live pour le suivi des demandes d’information et des échanges avec les familles. Êtes-vous disponible pour une courte démonstration ?" },
  clinic: { label: "Cliniques et centres de santé", subject: "Organiser les demandes administratives de votre établissement", email: "Bonjour [Prénom],\\n\\nElooGo Live aide les organisations à centraliser les conversations et à suivre les demandes de contact. Pour un établissement de santé, il peut servir à organiser les questions administratives et les demandes générales.\\n\\nIl ne doit pas être utilisé pour transmettre des informations médicales sensibles sans validation préalable des exigences de conformité et de sécurité applicables à votre établissement.\\n\\nSeriez-vous disponible pour un échange afin d’évaluer si le produit convient à vos besoins administratifs ?\\n\\nBien cordialement,\\n[Agent] — Équipe ElooGo\\ncontact@eloogo.app", whatsapp: "Bonjour [Prénom], je suis [Agent] de l’équipe ElooGo. Nous présentons ElooGo Live pour organiser les demandes générales et administratives reçues par les établissements. Nous pouvons faire une démonstration et vérifier ensemble si le cadre convient à votre organisation." },
  hotel: { label: "Hôtels et hébergements", subject: "Mieux suivre les demandes des voyageurs", email: "Bonjour [Prénom],\\n\\nLes voyageurs contactent souvent un établissement pour connaître les chambres, les services, les disponibilités ou les modalités d’arrivée. ElooGo Live permet de réunir les conversations et d’en suivre le traitement dans une boîte de réception.\\n\\nJe vous propose une démonstration courte adaptée au parcours de réservation et d’accueil de votre établissement.\\n\\nQuel moment serait le plus pratique pour vous ?\\n\\nBien cordialement,\\n[Agent] — Équipe ElooGo\\ncontact@eloogo.app", whatsapp: "Bonjour [Prénom], ici [Agent] de l’équipe ElooGo. ElooGo Live aide les hôtels à mieux suivre les questions des voyageurs avant et pendant leur séjour. Puis-je vous proposer une démonstration de 15 minutes ?" },
  construction: { label: "BTP, construction et services techniques", subject: "Centraliser les demandes de vos prospects et clients", email: "Bonjour [Prénom],\\n\\nPour une entreprise du BTP, les échanges peuvent concerner les devis, les rendez-vous, le suivi d’un chantier ou les demandes après intervention. ElooGo Live aide à regrouper les conversations et à conserver leur contexte.\\n\\nJe souhaiterais vous montrer le fonctionnement et recueillir votre avis sur son utilité pour [Entreprise].\\n\\nSeriez-vous disponible pour une présentation de 15 minutes ?\\n\\nBien cordialement,\\n[Agent] — Équipe ElooGo\\ncontact@eloogo.app", whatsapp: "Bonjour [Prénom], je suis [Agent] de l’équipe ElooGo. Nous présentons ElooGo Live, une boîte de réception pour organiser les échanges avec les prospects et clients, notamment les demandes de devis et de suivi. Souhaitez-vous voir une démonstration ?" },
} as const;

function LiveProspectingKit() {
  const [sector, setSector] = useState<keyof typeof LIVE_OUTREACH>("restaurant");
  const [channel, setChannel] = useState<"email" | "whatsapp">("email");
  const item = LIVE_OUTREACH[sector];
  const message = channel === "email" ? `Objet : ${item.subject}\\n\\n${item.email}` : item.whatsapp;
  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      toast.success("Message copié. Personnalisez-le avant l’envoi.");
    } catch {
      toast.error("Copie impossible sur cet appareil. Sélectionnez le texte pour le copier.");
    }
  }
  return <section className="space-y-4 rounded-2xl border bg-card p-5 sm:p-6">
    <div className="flex items-start gap-3"><div className="rounded-xl bg-primary/10 p-3 text-primary"><MessageCircle className="h-5 w-5" /></div><div><h2 className="text-lg font-semibold">Messages de prospection ElooGo Live</h2><p className="mt-1 text-sm text-muted-foreground">Choisissez le secteur et le canal, puis copiez un message à personnaliser pour l’entreprise contactée.</p></div></div>
    <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
      <label className="grid gap-1.5 text-sm font-medium">Secteur d’activité
        <select value={sector} onChange={(e) => setSector(e.target.value as keyof typeof LIVE_OUTREACH)} className="h-11 min-w-0 rounded-xl border bg-background px-3 font-normal">
          {Object.entries(LIVE_OUTREACH).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
        </select>
      </label>
      <div className="grid gap-1.5 text-sm font-medium">Canal
        <div className="flex gap-2">
          <Button type="button" variant={channel === "email" ? "default" : "outline"} onClick={() => setChannel("email")}><Mail className="mr-2 h-4 w-4" />E-mail</Button>
          <Button type="button" variant={channel === "whatsapp" ? "default" : "outline"} onClick={() => setChannel("whatsapp")}><MessageCircle className="mr-2 h-4 w-4" />WhatsApp</Button>
        </div>
      </div>
    </div>
    <textarea aria-label="Message de prospection à personnaliser" readOnly value={message} rows={channel === "email" ? 11 : 5} className="w-full resize-y rounded-xl border bg-muted/30 p-3 text-sm leading-6" />
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="max-w-xl text-xs leading-5 text-muted-foreground">Remplacez [Prénom], [Entreprise] et [Agent]. Vérifiez la bonne personne et respectez immédiatement toute demande de ne plus être contacté.</p><Button type="button" onClick={() => void copyMessage()}><Copy className="mr-2 h-4 w-4" />Copier le message</Button></div>
  </section>;
}

function PlatformStaffWorkspace() {
  const profile = useQuery({
    queryKey: ["my-platform-staff-profile"],
    queryFn: async () => {
      const { data, error } = await db.rpc("my_platform_staff_profile");
      if (error) throw error;
      return (data ?? null) as StaffProfile | null;
    },
  });
  const summary = useQuery({
    queryKey: ["my-platform-staff-summary"],
    enabled: Boolean(profile.data?.active),
    queryFn: async () => {
      const { data, error } = await db.rpc("my_platform_staff_summary");
      if (error) throw error;
      return data as StaffSummary;
    },
  });

  if (profile.isLoading) return <main className="grid min-h-[60vh] place-items-center"><LoaderCircle className="h-7 w-7 animate-spin text-primary" /></main>;
  if (profile.isError || !profile.data?.active) return <main className="mx-auto grid min-h-[60vh] max-w-xl place-items-center px-4 text-center"><div><Building2 className="mx-auto h-10 w-10 text-muted-foreground" /><h1 className="mt-4 text-xl font-semibold">Espace réservé aux collaborateurs</h1><p className="mt-2 text-sm text-muted-foreground">Ce compte ne dispose pas d’un accès actif à l’équipe ElooGo. Contactez le Super Admin si vous pensez qu’il s’agit d’une erreur.</p><Button asChild className="mt-5"><Link to="/app">Retour</Link></Button></div></main>;

  const department = profile.data.department;
  const config = DEPT[department];
  const Icon = config.icon;
  const data = summary.data;
  return <main className="mx-auto min-h-screen w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:py-10">
    <header className="relative rounded-3xl border bg-gradient-to-br from-primary/10 via-background to-background p-5 pr-16 sm:p-8 sm:pr-20"><div className="absolute right-4 top-4 sm:right-6 sm:top-6"><PlatformNotificationBell /></div>
      <div className="flex items-start gap-4"><div className="rounded-2xl bg-primary/10 p-3 text-primary"><Icon className="h-6 w-6" /></div><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">ElooGo · Espace équipe</p><h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{config.title}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{config.description}</p></div></div>
    </header>

    {(department === "support" || department === "product") && <><section className="rounded-2xl border bg-card p-5 sm:p-6"><Headset className="h-6 w-6 text-primary"/><h2 className="mt-3 text-lg font-semibold">Boîte de réception du support</h2><p className="mt-1 text-sm text-muted-foreground">Ouvrez les conversations des entreprises et répondez depuis l’espace sécurisé.</p><Button asChild className="mt-4"><Link to="/support">Ouvrir le support</Link></Button></section><SupportAgentProfile /><LiveProspectingKit /></>}
    {department === "recruitment" && <section className="rounded-2xl border bg-card p-5 sm:p-6"><BriefcaseBusiness className="h-6 w-6 text-primary"/><h2 className="mt-3 text-lg font-semibold">Candidatures & partenariats</h2><p className="mt-1 text-sm text-muted-foreground">Consultez les dossiers autorisés et mettez à jour leur statut.</p><Button asChild className="mt-4"><Link to="/admin-opportunites">Ouvrir les dossiers</Link></Button></section>}

    {summary.isError && <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">Les indicateurs n’ont pas pu être chargés. Actualisez la page ou contactez le Super Admin.</div>}
    {summary.isLoading && <div className="grid min-h-24 place-items-center"><LoaderCircle className="h-6 w-6 animate-spin text-primary"/></div>}
    {department === "finance" && data && <section className="space-y-4"><div className="grid gap-3 sm:grid-cols-2"><StatCard label="Factures à traiter" value={data.open_invoices ?? 0} icon={FileText}/><StatCard label="Demandes de versement en cours" value={data.pending_payouts ?? 0} icon={Wallet}/></div><div className="grid gap-3 lg:grid-cols-2"><article className="rounded-2xl border bg-card p-4 sm:p-5"><p className="text-sm font-semibold">Factures non réglées — par devise</p><p className="mt-2 text-sm text-muted-foreground">{currencySummary(data.unpaid_by_currency)}</p></article><article className="rounded-2xl border bg-card p-4 sm:p-5"><p className="text-sm font-semibold">Versements en attente — par devise</p><p className="mt-2 text-sm text-muted-foreground">{currencySummary(data.pending_payouts_by_currency)}</p></article></div><p className="text-xs text-muted-foreground">Accès en lecture seule. Aucun numéro de compte, bénéficiaire, identifiant ou détail personnel n’est exposé dans cet espace.</p></section>}
    {department === "operations" && data && <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><StatCard label="Entreprises inscrites" value={data.total_tenants ?? 0} icon={Building2}/><StatCard label="Entreprises actives" value={data.active_tenants ?? 0} icon={Activity}/><StatCard label="Sites publics publiés" value={data.published_sites ?? 0} icon={Globe}/><StatCard label="Conversations support ouvertes" value={data.open_support ?? 0} icon={Headset}/><StatCard label="Nouvelles candidatures" value={data.new_applications ?? 0} icon={BriefcaseBusiness}/></section>}
    <footer className="border-t pt-4 text-xs text-muted-foreground">Les accès sont limités par département et peuvent être désactivés à tout moment par le Super Admin.</footer>
  </main>;
}

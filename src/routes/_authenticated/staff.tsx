import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Activity, BriefcaseBusiness, Building2, FileText, Headset, LoaderCircle, Wallet, Globe, Wrench, Users, ShieldCheck } from "lucide-react";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { PlatformNotificationBell } from "@/components/notifications/PlatformNotificationBell";
import { SupportAgentProfile } from "@/components/support/SupportAgentProfile";
import { PlatformDepartmentWorkQueue } from "@/components/admin/PlatformDepartmentWorkQueue";

export const Route = createFileRoute("/_authenticated/staff")({
  head: () => ({ meta: [{ title: "Espace équipe — ElooGo" }, { name: "description", content: "Espace de travail sécurisé des collaborateurs ElooGo." }] }),
  component: PlatformStaffWorkspace,
});

type StaffProfile = { department: string; departments?: string[]; permissions: string[]; active: boolean };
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
const DEPT: Record<string, { title: string; description: string; icon: typeof Activity }> = {
  support: { title: "Support entreprises", description: "Répondez aux entreprises et suivez les conversations qui vous sont attribuées.", icon: Headset },
  recruitment: { title: "Recrutement & partenariats", description: "Examinez les candidatures et les demandes de partenariat.", icon: BriefcaseBusiness },
  finance: { title: "Finance — lecture seule", description: "Suivez les volumes financiers agrégés, sans accès aux données nominatives ni aux réglages de paiement.", icon: Wallet },
  operations: { title: "Opérations plateforme", description: "Suivez les indicateurs opérationnels de la plateforme sans accéder aux données privées des entreprises.", icon: Activity },
  product: { title: "Produit & innovation", description: "Accompagnez les équipes sur les évolutions produit, la qualité et les sujets d’innovation.", icon: Wrench },
  customer_success: { title: "Expérience & réussite client", description: "Accompagnez les clients, suivez leur satisfaction et coordonnez les actions de fidélisation.", icon: Users },
  security: { title: "Cybersécurité & anti-phishing", description: "Analysez les alertes, examinez les signalements et coordonnez la réponse aux menaces.", icon: ShieldCheck },
  compliance: { title: "Conformité & contrôle interne", description: "Réalisez les contrôles, vérifications et validations de conformité.", icon: FileText },
  technical: { title: "Support technique & infrastructure", description: "Diagnostiquez les incidents techniques et suivez les opérations d’infrastructure.", icon: Wrench },
  planning: { title: "Planification & gestion de projets", description: "Coordonnez les priorités, échéances et projets transversaux.", icon: Activity },
  communications: { title: "Communication institutionnelle", description: "Pilotez les communications officielles et les relations publiques.", icon: Globe },
  marketing: { title: "Marketing & acquisition", description: "Suivez les campagnes, l’acquisition et la visibilité de la plateforme.", icon: Activity },
  sales_partnerships: { title: "Développement commercial & partenariats", description: "Coordonnez les opportunités commerciales et les partenariats.", icon: BriefcaseBusiness },
  human_resources: { title: "Ressources humaines", description: "Assurez le suivi administratif et l’organisation des collaborateurs.", icon: Users },
};
function StatCard({ label, value, icon: Icon }: { label: string; value: string | number; icon: typeof Activity }) {
  return <article className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5"><div className="flex items-center justify-between gap-3"><p className="text-sm text-muted-foreground">{label}</p><Icon className="h-4 w-4 shrink-0 text-primary" /></div><p className="mt-3 text-2xl font-semibold tracking-tight">{value}</p></article>;
}
function currencySummary(values: Record<string, number> | undefined) {
  if (!values || !Object.keys(values).length) return "Aucun montant en attente";
  return Object.entries(values).map(([currency, amount]) => formatMoney(Number(amount), currency)).join(" · ");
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
  const config = DEPT[department] ?? { title: department.replaceAll("_", " "), description: "Espace de travail sécurisé de votre département ElooGo.", icon: Activity };
  const Icon = config.icon;
  const data = summary.data;
  return <main className="mx-auto min-h-screen w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:py-10">
    <header className="relative rounded-3xl border bg-gradient-to-br from-primary/10 via-background to-background p-5 pr-16 sm:p-8 sm:pr-20"><div className="absolute right-4 top-4 sm:right-6 sm:top-6"><PlatformNotificationBell /></div>
      <div className="flex items-start gap-4"><div className="rounded-2xl bg-primary/10 p-3 text-primary"><Icon className="h-6 w-6" /></div><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">ElooGo · Espace équipe</p><h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{config.title}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{config.description}</p></div></div>
    </header>

    <PlatformDepartmentWorkQueue departments={profile.data.departments ?? [department]} />

    {(department === "support" || department === "product") && <><section className="rounded-2xl border bg-card p-5 sm:p-6"><Headset className="h-6 w-6 text-primary"/><h2 className="mt-3 text-lg font-semibold">Boîte de réception du support</h2><p className="mt-1 text-sm text-muted-foreground">Ouvrez les conversations des entreprises et répondez depuis l’espace sécurisé.</p><Button asChild className="mt-4"><Link to="/support">Ouvrir le support</Link></Button></section><SupportAgentProfile /></>}
    {departments.includes("recruitment") && <section className="rounded-2xl border bg-card p-5 sm:p-6"><BriefcaseBusiness className="h-6 w-6 text-primary"/><h2 className="mt-3 text-lg font-semibold">Candidatures & partenariats</h2><p className="mt-1 text-sm text-muted-foreground">Consultez les dossiers autorisés et mettez à jour leur statut.</p><Button asChild className="mt-4"><Link to="/admin-opportunites">Ouvrir les dossiers</Link></Button></section>}

    {summary.isError && <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">Les indicateurs n’ont pas pu être chargés. Actualisez la page ou contactez le Super Admin.</div>}
    {summary.isLoading && <div className="grid min-h-24 place-items-center"><LoaderCircle className="h-6 w-6 animate-spin text-primary"/></div>}
    {departments.includes("finance") && data && <section className="space-y-4"><div className="grid gap-3 sm:grid-cols-2"><StatCard label="Factures à traiter" value={data.open_invoices ?? 0} icon={FileText}/><StatCard label="Demandes de versement en cours" value={data.pending_payouts ?? 0} icon={Wallet}/></div><div className="grid gap-3 lg:grid-cols-2"><article className="rounded-2xl border bg-card p-4 sm:p-5"><p className="text-sm font-semibold">Factures non réglées — par devise</p><p className="mt-2 text-sm text-muted-foreground">{currencySummary(data.unpaid_by_currency)}</p></article><article className="rounded-2xl border bg-card p-4 sm:p-5"><p className="text-sm font-semibold">Versements en attente — par devise</p><p className="mt-2 text-sm text-muted-foreground">{currencySummary(data.pending_payouts_by_currency)}</p></article></div><p className="text-xs text-muted-foreground">Accès en lecture seule. Aucun numéro de compte, bénéficiaire, identifiant ou détail personnel n’est exposé dans cet espace.</p></section>}
    {departments.includes("operations") && data && <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><StatCard label="Entreprises inscrites" value={data.total_tenants ?? 0} icon={Building2}/><StatCard label="Entreprises actives" value={data.active_tenants ?? 0} icon={Activity}/><StatCard label="Sites publics publiés" value={data.published_sites ?? 0} icon={Globe}/><StatCard label="Conversations support ouvertes" value={data.open_support ?? 0} icon={Headset}/><StatCard label="Nouvelles candidatures" value={data.new_applications ?? 0} icon={BriefcaseBusiness}/></section>}
    <footer className="border-t pt-4 text-xs text-muted-foreground">Les accès sont limités par département et peuvent être désactivés à tout moment par le Super Admin.</footer>
  </main>;
}

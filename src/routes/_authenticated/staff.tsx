import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Activity, ArrowUpRight, BookOpen, BriefcaseBusiness, Building2, FileText, Globe, Headset, Inbox, LoaderCircle, ShieldCheck, Users, Wallet, Wrench, UserCircle2, LogOut, Menu, X, MoreHorizontal } from "lucide-react";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { PlatformNotificationBell } from "@/components/notifications/PlatformNotificationBell";
import { SupportAgentProfile } from "@/components/support/SupportAgentProfile";
import { PlatformDepartmentWorkspace } from "@/components/admin/PlatformDepartmentWorkspace";
import { ElooGoSupportInbox } from "@/components/admin/ElooGoSupportInbox";
import { PlatformCustomerEmailInbox } from "@/components/admin/PlatformCustomerEmailInbox";
import { SupportResources } from "@/components/support/SupportResources";
import { SupportOperationsDashboard } from "@/components/support/SupportOperationsDashboard";
import { TenantEmailSecuritySupportQueue } from "@/components/admin/TenantEmailSecuritySupportQueue";
import { MfaGate } from "@/components/security/MfaGate";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/staff")({
  head: () => ({ meta: [{ title: "Espace Agents — ElooGo" }, { name: "description", content: "Espace de travail sécurisé des collaborateurs ElooGo." }, { name: "robots", content: "noindex" }] }),
  component: () => <MfaGate><PlatformStaffWorkspace /></MfaGate>,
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
type WorkspaceSection = "overview" | "department" | "inboxBusinesses" | "inboxVisitors" | "inboxForms" | "emails" | "mailboxes" | "resources" | "quality" | "security" | "finance" | "recruitment" | "profile";
const DEPT: Record<string, { title: string; description: string; icon: typeof Activity }> = {
  support: { title: "Direction du support client", description: "Traitez les demandes des entreprises, des visiteurs et les sollicitations entrantes.", icon: Headset },
  recruitment: { title: "Recrutement & partenariats", description: "Examinez les candidatures et les demandes de partenariat autorisées.", icon: BriefcaseBusiness },
  finance: { title: "Direction financière", description: "Consultez les indicateurs financiers agrégés autorisés à votre fonction.", icon: Wallet },
  operations: { title: "Opérations plateforme", description: "Suivez les indicateurs opérationnels et les dossiers relevant de votre périmètre.", icon: Activity },
  product: { title: "Produit & innovation", description: "Coordonnez les sujets produit, qualité et amélioration continue.", icon: Wrench },
  customer_success: { title: "Expérience & réussite client", description: "Accompagnez les clients et coordonnez les actions de réussite client.", icon: Users },
  security: { title: "Cybersécurité & anti-phishing", description: "Analysez les alertes et coordonnez la réponse aux menaces.", icon: ShieldCheck },
  compliance: { title: "Conformité & contrôle interne", description: "Réalisez les contrôles et examens relevant de votre périmètre.", icon: FileText },
  technical: { title: "Support technique & infrastructure", description: "Suivez les incidents techniques et les opérations d’infrastructure.", icon: Wrench },
  planning: { title: "Planification & gestion de projets", description: "Coordonnez les priorités, échéances et projets transversaux.", icon: Activity },
  communications: { title: "Communication institutionnelle", description: "Préparez les communications officielles et les relations publiques.", icon: Globe },
  marketing: { title: "Marketing & acquisition", description: "Suivez les campagnes et les actions d’acquisition.", icon: Activity },
  sales_partnerships: { title: "Développement commercial", description: "Coordonnez les opportunités commerciales et les partenariats.", icon: BriefcaseBusiness },
  human_resources: { title: "Ressources humaines", description: "Assurez le suivi administratif et l’organisation des collaborateurs.", icon: Users },
};
const SECTION_META: Record<WorkspaceSection, { label: string; icon: typeof Activity }> = {
  overview: { label: "Vue d’ensemble", icon: Activity },
  department: { label: "Mon département", icon: FileText },
  inboxBusinesses: { label: "Demandes des entreprises", icon: Building2 },
  inboxVisitors: { label: "Messages des visiteurs", icon: Globe },
  inboxForms: { label: "Formulaires & contacts", icon: FileText },
  emails: { label: "E-mails externes", icon: Inbox },
  mailboxes: { label: "Boîtes e-mail ElooGo", icon: Inbox },
  resources: { label: "Ressources", icon: BookOpen },
  quality: { label: "Qualité & SLA", icon: Activity },
  security: { label: "Sécurité", icon: ShieldCheck },
  finance: { label: "Finance", icon: Wallet },
  recruitment: { label: "Recrutement", icon: BriefcaseBusiness },
  profile: { label: "Mon profil", icon: UserCircle2 },
};
const SECTION_GROUP: Record<WorkspaceSection, string> = {
  overview: "Accueil & pilotage", department: "Accueil & pilotage",
  inboxBusinesses: "Relation client", inboxVisitors: "Relation client", inboxForms: "Relation client",
  emails: "Communication", mailboxes: "Communication", resources: "Communication",
  quality: "Qualité & performance", security: "Sécurité & conformité",
  finance: "Gestion financière", recruitment: "Talents & recrutement", profile: "Compte professionnel",
};
function currencySummary(values: Record<string, number> | undefined) {
  if (!values || !Object.keys(values).length) return "Aucun montant en attente";
  return Object.entries(values).map(([currency, amount]) => formatMoney(Number(amount), currency)).join(" · ");
}
function Metric({ label, value, icon: Icon }: { label: string; value: string | number; icon: typeof Activity }) {
  return <article className="min-w-0 border-t py-4"><div className="flex items-center gap-2 text-muted-foreground"><Icon className="h-4 w-4 shrink-0"/><p className="text-xs sm:text-sm">{label}</p></div><p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p></article>;
}

function PlatformStaffWorkspace() {
  const [section, setSection] = useState<WorkspaceSection>(() => {
    if (typeof window === "undefined") return "overview";
    const value = new URLSearchParams(window.location.search).get("section");
    return value === "inbox" ? "inboxBusinesses" : value && Object.prototype.hasOwnProperty.call(SECTION_META, value) ? value as WorkspaceSection : "overview";
  });
  const [showMore, setShowMore] = useState(false);
  const profile = useQuery({
    queryKey: ["my-platform-staff-profile"],
    queryFn: async () => {
      const { data, error } = await db.rpc("my_platform_staff_profile");
      if (error) throw error;
      return (data ?? null) as StaffProfile | null;
    },
    retry: 1,
  });
  const departments = profile.data?.departments?.length ? profile.data.departments : profile.data?.department ? [profile.data.department] : [];
  const permissions = profile.data?.permissions ?? [];
  const canSupport = permissions.includes("support.manage") || departments.includes("support");
  const canSecurity = permissions.includes("security.manage") || permissions.includes("compliance.manage");
  const canFinance = departments.includes("finance") || permissions.includes("finance.read");
  const canRecruitment = departments.includes("recruitment") || permissions.includes("opportunities.manage");
  const canQuality = permissions.includes("support.manage");
  const summary = useQuery({
    queryKey: ["my-platform-staff-summary"],
    enabled: Boolean(profile.data?.active && (canFinance || departments.includes("operations"))),
    queryFn: async () => {
      const { data, error } = await db.rpc("my_platform_staff_summary");
      if (error) throw error;
      return data as StaffSummary;
    },
  });
  const available = useMemo<WorkspaceSection[]>(() => [
    "overview", "department",
    ...(canSupport ? ["inboxBusinesses", "inboxVisitors", "inboxForms", "emails", "mailboxes", "resources"] as WorkspaceSection[] : []),
    ...(canQuality ? ["quality"] as WorkspaceSection[] : []),
    ...(canSecurity ? ["security"] as WorkspaceSection[] : []),
    ...(canFinance ? ["finance"] as WorkspaceSection[] : []),
    ...(canRecruitment ? ["recruitment"] as WorkspaceSection[] : []),
    ...(canSupport ? ["profile"] as WorkspaceSection[] : []),
  ], [canSupport, canQuality, canSecurity, canFinance, canRecruitment]);
  useEffect(() => {
    if (profile.data?.active && !available.includes(section)) setSection("overview");
  }, [available, profile.data?.active, section]);
  useEffect(() => {
    if (!profile.data?.active) return;
    const url = new URL(window.location.href);
    if (section === "overview") url.searchParams.delete("section");
    else url.searchParams.set("section", section);
    window.history.replaceState({ ...window.history.state, eloogoStaffSection: section }, "", url);
  }, [section, profile.data?.active]);
  useEffect(() => {
    const onPopState = () => {
      const value = new URLSearchParams(window.location.search).get("section");
      setSection(value === "inbox" ? "inboxBusinesses" : value && Object.prototype.hasOwnProperty.call(SECTION_META, value) ? value as WorkspaceSection : "overview");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  if (profile.isLoading) return <main className="grid min-h-[60vh] place-items-center"><LoaderCircle className="h-7 w-7 animate-spin text-primary"/></main>;
  if (profile.isError || !profile.data?.active) return <main className="mx-auto grid min-h-[60vh] max-w-xl place-items-center px-4 text-center"><div><Building2 className="mx-auto h-10 w-10 text-muted-foreground"/><h1 className="mt-4 text-xl font-semibold">Accès réservé aux agents ElooGo</h1><p className="mt-2 text-sm text-muted-foreground">Cet espace n’est pas ouvert à l’inscription libre. Il est accessible uniquement après acceptation d’une invitation ElooGo valide et activation du compte par le système.</p><Button asChild className="mt-5"><Link to="/platform-staff-login">Retour à la connexion agents</Link></Button></div></main>;

  const primaryDepartment = departments[0] ?? profile.data.department;
  const config = DEPT[primaryDepartment] ?? { title: primaryDepartment.replaceAll("_", " "), description: "Espace de travail sécurisé de votre département ElooGo.", icon: Activity };
  const Icon = config.icon;
  const select = (next: WorkspaceSection) => { setSection(next); setShowMore(false); };
  const mobilePrimary = (["overview", "department", canSupport ? "inboxBusinesses" : canSecurity ? "security" : canFinance ? "finance" : canRecruitment ? "recruitment" : "profile"] as WorkspaceSection[]).filter((id, index, all) => available.includes(id) && all.indexOf(id) === index).slice(0, 3);
  const signOut = async () => { const { error } = await supabase.auth.signOut({ scope: "local" }); if (error) { toast.error("La déconnexion n’a pas abouti. Réessayez."); return; } window.location.replace("/platform-staff-login"); };
  return <div className="min-h-[100dvh] min-w-0 bg-muted/20 lg:flex">
    <aside className="hidden w-64 shrink-0 border-r bg-background lg:sticky lg:top-0 lg:flex lg:h-[100dvh] lg:flex-col">
      <div className="border-b p-5"><p className="text-xs font-bold uppercase tracking-[.18em] text-primary">ElooGo</p><p className="mt-2 text-lg font-semibold">Espace Agents</p><p className="mt-1 text-xs text-muted-foreground">Accès selon vos départements et permissions</p></div>
      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3" aria-label="Navigation de l’espace agents">
        {available.map((id, index) => { const ItemIcon = SECTION_META[id].icon; const group = SECTION_GROUP[id]; return <div key={id}>{SECTION_GROUP[available[index - 1]] !== group && <p className="px-3 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/70">{group}</p>}<button type="button" onClick={() => select(id)} aria-current={section === id ? "page" : undefined} className={"flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition " + (section === id ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-muted")}><ItemIcon className="h-4 w-4 shrink-0"/><span className="min-w-0 flex-1">{SECTION_META[id].label}</span></button></div>; })}
      </nav>
      <div className="shrink-0 border-t p-4"><p className="text-xs font-medium">{config.title}</p><p className="mt-1 text-[11px] text-muted-foreground">{departments.length} département(s) attribué(s)</p><Link to="/app" className="mt-3 flex items-center text-xs text-muted-foreground hover:text-foreground">Mes espaces ElooGo <ArrowUpRight className="ml-1 h-3.5 w-3.5"/></Link><button type="button" onClick={()=>void signOut()} className="mt-3 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground"><LogOut className="h-4 w-4"/>Déconnexion</button></div>
    </aside>
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="sticky top-0 z-30 flex min-w-0 items-center justify-between gap-3 border-b bg-background/95 px-3 py-3 backdrop-blur sm:px-5">
        <div className="flex min-w-0 items-center gap-2"><button type="button" onClick={()=>setShowMore(true)} aria-label="Ouvrir le menu des rubriques" title="Menu" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border text-muted-foreground transition hover:bg-muted lg:hidden"><Menu className="h-5 w-5"/></button><div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[.16em] text-primary">ElooGo · Espace Agents</p><h1 className="truncate text-base font-semibold sm:text-lg">{SECTION_META[section].label}</h1></div></div>
        <div className="flex shrink-0 items-center gap-2"><PlatformNotificationBell/><Link to="/compte" aria-label="Mon compte" className="grid h-9 w-9 place-items-center rounded-full border text-muted-foreground hover:bg-muted"><UserCircle2 className="h-5 w-5"/></Link></div>
      </header>
      <main className="mx-auto w-full max-w-[1500px] min-w-0 flex-1 space-y-6 px-3 py-5 pb-24 sm:px-5 sm:py-7 lg:px-8 lg:pb-8">
        {section === "overview" && <>
          <section className="border-b pb-5"><div className="flex items-start gap-3"><span className="rounded-2xl bg-primary/10 p-3 text-primary"><Icon className="h-6 w-6"/></span><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[.15em] text-primary">Espace professionnel sécurisé</p><h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{config.title}</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">{config.description}</p></div></div><div className="mt-4 flex flex-wrap gap-2">{departments.map(code=><span key={code} className="rounded-full border bg-background px-3 py-1 text-xs">{DEPT[code]?.title ?? code.replaceAll("_"," ")}</span>)}</div></section>
          <section className="grid gap-3 sm:grid-cols-2"><button onClick={()=>select("department")} className="flex min-w-0 items-center gap-3 rounded-2xl border bg-background p-4 text-left hover:border-primary/50"><FileText className="h-5 w-5 shrink-0 text-primary"/><span className="min-w-0"><strong className="block text-sm">Mes dossiers</strong><span className="text-xs text-muted-foreground">Dossiers, transferts, validations et historique de vos départements.</span></span><ArrowUpRight className="h-4 w-4 shrink-0"/></button>{canSupport&&<button onClick={()=>select("inboxBusinesses")} className="flex min-w-0 items-center gap-3 rounded-2xl border bg-background p-4 text-left hover:border-primary/50"><Inbox className="h-5 w-5 shrink-0 text-primary"/><span className="min-w-0"><strong className="block text-sm">Demandes des entreprises</strong><span className="text-xs text-muted-foreground">Conversations et suivi des entreprises clientes.</span></span><ArrowUpRight className="h-4 w-4 shrink-0"/></button>}</section>
          {summary.isError && <p role="alert" className="rounded-xl border border-destructive/30 p-3 text-sm text-destructive">Les indicateurs autorisés n’ont pas pu être chargés.</p>}
          {departments.includes("operations") && summary.data && <section><h3 className="text-sm font-semibold">Indicateurs opérationnels autorisés</h3><div className="mt-2 grid grid-cols-2 gap-x-5 sm:grid-cols-3"><Metric label="Entreprises inscrites" value={summary.data.total_tenants ?? 0} icon={Building2}/><Metric label="Entreprises actives" value={summary.data.active_tenants ?? 0} icon={Activity}/><Metric label="Sites publiés" value={summary.data.published_sites ?? 0} icon={Globe}/></div></section>}
        </>}
        {section === "department" && <PlatformDepartmentWorkspace departments={departments}/>}
        {section === "inboxBusinesses" && canSupport && <section className="flex h-[calc(100dvh-150px)] min-h-[520px] min-w-0 flex-col"><header className="shrink-0 border-b pb-3"><h2 className="text-xl font-semibold">Demandes des entreprises</h2><p className="text-sm text-muted-foreground">Conversations et suivi des entreprises clientes.</p></header><div className="min-h-0 flex-1"><ElooGoSupportInbox fullScreen initialTab="business" hideTabs /></div></section>}
        {section === "inboxVisitors" && canSupport && <section className="flex h-[calc(100dvh-150px)] min-h-[520px] min-w-0 flex-col"><header className="shrink-0 border-b pb-3"><h2 className="text-xl font-semibold">Messages des visiteurs</h2><p className="text-sm text-muted-foreground">Échanges issus du site public ElooGo.</p></header><div className="min-h-0 flex-1"><ElooGoSupportInbox fullScreen initialTab="public" hideTabs /></div></section>}
        {section === "inboxForms" && canSupport && <section className="flex h-[calc(100dvh-150px)] min-h-[520px] min-w-0 flex-col"><header className="shrink-0 border-b pb-3"><h2 className="text-xl font-semibold">Formulaires & contacts</h2><p className="text-sm text-muted-foreground">Demandes transmises par les formulaires de contact.</p></header><div className="min-h-0 flex-1"><ElooGoSupportInbox fullScreen initialTab="contact" hideTabs /></div></section>}
        {section === "emails" && canSupport && <section><header className="mb-4 border-b pb-3"><h2 className="text-xl font-semibold">Correspondance externe</h2><p className="text-sm text-muted-foreground">Suivi des échanges e-mail autorisés à votre équipe.</p></header><PlatformCustomerEmailInbox view="external"/></section>}
        {section === "mailboxes" && canSupport && <section><header className="mb-4 border-b pb-3"><h2 className="text-xl font-semibold">Boîtes e-mail ElooGo</h2><p className="text-sm text-muted-foreground">Messages reçus sur les adresses officielles accessibles à votre équipe.</p></header><PlatformCustomerEmailInbox view="mailboxes"/></section>}
        {section === "resources" && canSupport && <section><header className="mb-4 border-b pb-3"><h2 className="text-xl font-semibold">Ressources de l’équipe</h2><p className="text-sm text-muted-foreground">Procédures, réponses de référence et calendrier de service.</p></header><SupportResources isAdmin={false}/></section>}
        {section === "quality" && canQuality && <section><header className="mb-4 border-b pb-3"><h2 className="text-xl font-semibold">Qualité de service & SLA</h2><p className="text-sm text-muted-foreground">Suivi des délais, escalades et retours clients autorisés.</p></header><SupportOperationsDashboard/></section>}
        {section === "security" && canSecurity && <section><header className="mb-4 border-b pb-3"><h2 className="text-xl font-semibold">Dossiers de sécurité</h2><p className="text-sm text-muted-foreground">Analyse et suivi des signalements dans le périmètre de votre rôle.</p></header><TenantEmailSecuritySupportQueue mode="security"/></section>}
        {section === "finance" && canFinance && <section className="space-y-4"><header className="border-b pb-3"><h2 className="text-xl font-semibold">Synthèse financière</h2><p className="text-sm text-muted-foreground">Lecture seule : données agrégées, sans coordonnées bancaires ni informations personnelles.</p></header>{summary.isLoading?<div className="grid min-h-24 place-items-center"><LoaderCircle className="h-6 w-6 animate-spin"/></div>:summary.isError?<p className="text-sm text-destructive">Synthèse financière indisponible.</p>:<><div className="grid gap-3 sm:grid-cols-2"><Metric label="Factures à traiter" value={summary.data?.open_invoices ?? 0} icon={FileText}/><Metric label="Reversements en cours" value={summary.data?.pending_payouts ?? 0} icon={Wallet}/></div><div className="grid gap-3 sm:grid-cols-2"><article className="min-w-0 border-t py-4"><p className="text-sm font-semibold">Factures non réglées — par devise</p><p className="mt-2 break-words text-sm text-muted-foreground">{currencySummary(summary.data?.unpaid_by_currency)}</p></article><article className="min-w-0 border-t py-4"><p className="text-sm font-semibold">Reversements en attente — par devise</p><p className="mt-2 break-words text-sm text-muted-foreground">{currencySummary(summary.data?.pending_payouts_by_currency)}</p></article></div></>}</section>}
        {section === "recruitment" && canRecruitment && <section className="rounded-2xl border bg-background p-5 sm:p-7"><BriefcaseBusiness className="h-7 w-7 text-primary"/><h2 className="mt-3 text-lg font-semibold">Candidatures & partenariats</h2><p className="mt-1 text-sm text-muted-foreground">Accédez aux dossiers de recrutement et de partenariat autorisés par votre affectation.</p><Button asChild className="mt-4"><Link to="/admin-opportunites">Ouvrir les dossiers <ArrowUpRight className="ml-2 h-4 w-4"/></Link></Button></section>}
        {section === "profile" && canSupport && <section><header className="mb-4 border-b pb-3"><h2 className="text-xl font-semibold">Mon identité professionnelle</h2><p className="text-sm text-muted-foreground">Informations affichées dans les échanges et réponses que vous êtes autorisé à traiter.</p></header><SupportAgentProfile/></section>}
      </main>
      {showMore&&<div className="fixed inset-0 z-[60] lg:hidden"><button type="button" aria-label="Fermer le menu" onClick={()=>setShowMore(false)} className="absolute inset-0 bg-black/45"/><aside className="absolute inset-y-0 left-0 flex w-[min(88vw,22rem)] flex-col overflow-hidden border-r bg-background shadow-2xl animate-in slide-in-from-left"><div className="flex shrink-0 items-center justify-between border-b p-4"><div><p className="text-xs font-semibold uppercase tracking-widest text-primary">ElooGo</p><p className="mt-1 font-semibold">Espace Agents</p></div><button type="button" aria-label="Fermer" onClick={()=>setShowMore(false)} className="grid h-9 w-9 place-items-center rounded-lg border"><X className="h-4 w-4"/></button></div><nav className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3" aria-label="Toutes les rubriques agents">{available.map((id,index)=>{const ItemIcon=SECTION_META[id].icon;const group=SECTION_GROUP[id];return <div key={id}>{SECTION_GROUP[available[index-1]]!==group&&<p className="px-3 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/70">{group}</p>}<button type="button" onClick={()=>select(id)} aria-current={section===id?"page":undefined} className={"flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm "+(section===id?"bg-primary/10 font-semibold text-primary":"text-muted-foreground hover:bg-muted")}><ItemIcon className="h-4 w-4 shrink-0"/><span>{SECTION_META[id].label}</span></button></div>;})}</nav><div className="shrink-0 border-t p-4"><Link to="/compte" onClick={()=>setShowMore(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted"><UserCircle2 className="h-4 w-4"/>Mon compte</Link><button type="button" onClick={()=>void signOut()} className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted-foreground hover:bg-muted"><LogOut className="h-4 w-4"/>Déconnexion</button></div></aside></div>}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] pt-1 backdrop-blur lg:hidden" aria-label="Navigation principale agents">
        {mobilePrimary.map(id=>{const ItemIcon=SECTION_META[id].icon;return <button key={id} type="button" onClick={()=>select(id)} aria-current={section===id?"page":undefined} className={"flex min-w-0 flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] "+(section===id?"font-semibold text-primary":"text-muted-foreground")}><ItemIcon className="h-5 w-5"/><span className="max-w-full truncate">{SECTION_META[id].label}</span></button>;})}
        <button type="button" onClick={()=>setShowMore(true)} className={"flex min-w-0 flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] "+(showMore?"font-semibold text-primary":"text-muted-foreground")}><MoreHorizontal className="h-5 w-5"/><span>Plus</span></button>
      </nav>
    </div>
  </div>;
}

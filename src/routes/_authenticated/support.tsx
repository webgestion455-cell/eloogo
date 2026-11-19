import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { MfaGate } from "@/components/security/MfaGate";
import { ElooGoSupportInbox } from "@/components/admin/ElooGoSupportInbox";
import { PlatformCustomerEmailInbox } from "@/components/admin/PlatformCustomerEmailInbox";
import { PlatformStaffManager } from "@/components/admin/PlatformStaffManager";
import { PlatformEmailBrandSettings } from "@/components/admin/PlatformEmailBrandSettings";
import { TenantEmailSecuritySupportQueue } from "@/components/admin/TenantEmailSecuritySupportQueue";
import { SupportAgentProfile } from "@/components/support/SupportAgentProfile";
import { SupportOperationsDashboard } from "@/components/support/SupportOperationsDashboard";
import { SupportResources } from "@/components/support/SupportResources";
import { PlatformNotificationBell } from "@/components/notifications/PlatformNotificationBell";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { db } from "@/lib/db";
import { Activity, ArrowUpRight, BookOpen, Building2, Headset, Inbox, LayoutDashboard, LogOut, Mail, Menu, MoreHorizontal, Settings2, ShieldAlert, Users, X } from "lucide-react";

export const Route = createFileRoute("/_authenticated/support")({
  head: () => ({ meta: [{ title: "Centre de support ElooGo" }, { name: "description", content: "Centre de support et de relation client ElooGo." }, { name: "robots", content: "noindex" }] }),
  component: () => <MfaGate><SupportWorkspace /></MfaGate>,
});

type Section = "overview" | "inbox" | "emails" | "mailboxes" | "resources" | "team" | "identity" | "operations" | "security";

const SUPPORT_SECTIONS: Section[] = ["overview", "inbox", "emails", "mailboxes", "resources", "team", "identity", "operations", "security"];
function readSupportSection(): Section {
  if (typeof window === "undefined") return "overview";
  const value = new URLSearchParams(window.location.search).get("section");
  return SUPPORT_SECTIONS.includes(value as Section) ? value as Section : "overview";
}

function SupportWorkspace() {
  const [section, setSection] = useState<Section>(readSupportSection);
  const [initialConversationId, setInitialConversationId] = useState<string | undefined>();
  const [initialEmailConversationId, setInitialEmailConversationId] = useState<string | undefined>();
  const [initialMailboxConversationId, setInitialMailboxConversationId] = useState<string | undefined>();
  const [initialInboxTab, setInitialInboxTab] = useState<"business" | "public" | "contact">("business");
  useEffect(() => {
    const restoreSection = () => setSection(readSupportSection());
    window.addEventListener("popstate", restoreSection);
    return () => window.removeEventListener("popstate", restoreSection);
  }, []);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const validId = (value: string | null) => value && /^[0-9a-f-]{36}$/i.test(value) ? value : undefined;
    const businessId = validId(params.get("conversation"));
    const publicId = validId(params.get("publicConversation"));
    const contactId = validId(params.get("contact"));
    const emailId = validId(params.get("emailConversation"));
    if (params.get("section") === "mailboxes") {
      setSection("mailboxes");
      setInitialMailboxConversationId(emailId);
      return;
    }
    if (emailId || params.get("section") === "emails") {
      setSection("emails");
      setInitialEmailConversationId(emailId);
      return;
    }
    if (businessId || publicId || contactId || params.get("section") === "inbox") {
      setSection("inbox");
      setInitialConversationId(businessId || publicId || contactId);
      if (params.get("tab") === "public" || publicId) setInitialInboxTab("public");
      else if (params.get("tab") === "contact" || contactId) setInitialInboxTab("contact");
    }
  }, []);
  const [moreOpen, setMoreOpen] = useState(false);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const access = useQuery({
    queryKey: ["platform-support-access"],
    queryFn: async () => {
      const { data: admin, error: adminError } = await db.rpc("claim_platform_admin");
      if (adminError) throw adminError;
      if (admin) return { allowed: true, admin: true, securityOnly: false };
      const { data: direct, error: directError } = await db.rpc("claim_platform_support");
      if (directError) throw directError;
      const { data: staff, error: staffError } = await db.rpc("claim_platform_staff_permission", { p_permission: "support.manage" });
      if (staffError) throw staffError;
      const { data: security, error: securityError } = await db.rpc("claim_platform_staff_permission", { p_permission: "security.manage" });
      if (securityError) throw securityError;
      const { data: compliance, error: complianceError } = await db.rpc("claim_platform_staff_permission", { p_permission: "compliance.manage" });
      if (complianceError) throw complianceError;
      return { allowed: Boolean(direct || staff || security || compliance), admin: false, securityOnly: Boolean((security || compliance) && !direct && !staff) };
    },
  });
  useEffect(() => {
    if (access.data?.securityOnly) {
      setSection("security");
      const url = new URL(window.location.href);
      url.searchParams.set("section", "security");
      window.history.replaceState({ ...window.history.state, eloogoSupportSection: "security" }, "", url);
    }
  }, [access.data?.securityOnly]);
  const stats = useQuery({
    queryKey: ["eloogo-support-center-stats-v2"],
    enabled: access.data?.allowed === true && access.data?.securityOnly !== true,
    refetchInterval: 5000,
    queryFn: async () => {
      const client = supabase as any;
      const count = async (table: string, filters: (q: any) => any = q => q) => {
        try {
          let q = client.from(table).select("id", { count: "exact", head: true });
          q = filters(q);
          const { count: n, error } = await q;
          if (error) return null;
          return n ?? 0;
        } catch {
          return null;
        }
      };
      const [business, visitors, contacts, emails] = await Promise.all([
        count("eloogo_support_conversations", q => q.neq("status", "resolved")),
        count("eloogo_public_support_conversations", q => q.neq("status", "resolved")),
        count("contact_messages", q => q.eq("handled", false)),
        count("platform_customer_email_conversations", q => q.eq("status", "open")),
      ]);
      return { business, visitors, contacts, emails, partial: [business, visitors, contacts, emails].some(value => value === null) };
    },
  });

  async function signOut() {
    await supabase.auth.signOut({ scope: "global" });
    await qc.clear();
    await navigate({ to: "/auth", replace: true });
  }
  if (access.isLoading) return <div className="grid min-h-[70vh] place-items-center text-muted-foreground"><Activity className="h-7 w-7 animate-pulse" /></div>;
  if (access.isError || !access.data?.allowed) return (
    <main className="grid min-h-[70vh] place-items-center p-6 text-center">
      <div className="max-w-md"><ShieldAlert className="mx-auto h-10 w-10 text-muted-foreground" /><h1 className="mt-4 text-xl font-semibold">Accès réservé au Centre de support</h1><p className="mt-2 text-sm text-muted-foreground">Votre compte ne dispose pas des autorisations nécessaires.</p><Button asChild className="mt-5"><Link to="/app">Retour à mes espaces</Link></Button></div>
    </main>
  );

  const nav: { id: Section; label: string; short: string; detail: string; icon: typeof Inbox }[] = [
    { id: "overview", label: "Vue d’ensemble", short: "Accueil", detail: "Activité et demandes à traiter", icon: LayoutDashboard },
    { id: "inbox", label: "Boîte de réception", short: "Tickets", detail: "Entreprises, visiteurs et formulaires", icon: Inbox },
    { id: "emails", label: "E-mails externes", short: "E-mails", detail: "Correspondances avec les contacts", icon: Mail },
    { id: "mailboxes", label: "Boîtes e-mail ElooGo", short: "Boîtes", detail: "Adresses officielles et messages entrants", icon: Inbox },
    { id: "resources", label: "Ressources", short: "Base", detail: "Connaissances, réponses et calendrier", icon: BookOpen },
    { id: "team", label: "Équipe & départements", short: "Équipe", detail: "Agents, invitations et accès", icon: Users },
    { id: "identity", label: "Identité du support", short: "Identité", detail: "Identité e-mail et profil agent", icon: Settings2 },
    { id: "operations", label: "Pilotage & SLA", short: "Pilotage", detail: "Délais, escalades et satisfaction", icon: Activity },
    { id: "security", label: "Dossiers anti-phishing", short: "Sécurité", detail: "Examen des signalements et restrictions e-mail", icon: ShieldAlert },
  ];
  const visibleNav = access.data.securityOnly ? nav.filter(item => item.id === "security") : nav;
  const current = visibleNav.find(item => item.id === section) || nav.find(item => item.id === "security")!;
  const selectSection = (id: Section) => {
    setSection(id);
    setMoreOpen(false);
    const url = new URL(window.location.href);
    url.searchParams.set("section", id);
    window.history.pushState({ ...window.history.state, eloogoSupportSection: id }, "", url);
  };

  return <div className="min-h-[100dvh] bg-background lg:flex">
    <aside className="hidden w-[260px] shrink-0 border-r bg-background lg:flex lg:flex-col">
      <div className="border-b px-5 py-5"><Logo/><p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Centre de support</p><p className="mt-1 text-xs text-muted-foreground">Espace de travail ElooGo</p></div>
      <nav className="flex-1 space-y-1 p-3" aria-label="Navigation du centre de support">
        {visibleNav.map(item => <button key={item.id} onClick={() => selectSection(item.id)} aria-current={section===item.id?"page":undefined} className={"flex w-full items-center gap-3 border-l-2 px-3 py-3 text-left transition "+(section===item.id?"border-primary bg-primary/[0.06] text-primary":"border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>
          <item.icon className="h-[18px] w-[18px] shrink-0"/><span className="min-w-0"><span className="block text-sm font-semibold">{item.label}</span><span className="mt-0.5 block text-[11px] opacity-75">{item.detail}</span></span>
        </button>)}
      </nav>
      <div className="space-y-1 border-t p-3"><Link to="/staff" className="flex items-center gap-3 px-3 py-2.5 text-sm text-muted-foreground hover:text-foreground"><Users className="h-4 w-4"/>Mon espace équipe</Link><Link to="/app" className="flex items-center gap-3 px-3 py-2.5 text-sm text-muted-foreground hover:text-foreground"><Building2 className="h-4 w-4"/>Mes espaces</Link><button onClick={() => void signOut()} className="flex w-full items-center gap-3 px-3 py-2.5 text-sm text-muted-foreground hover:text-foreground"><LogOut className="h-4 w-4"/>Déconnexion</button></div>
    </aside>
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b bg-background px-3 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" onClick={() => setWorkspaceMenuOpen(true)} aria-label="Ouvrir le menu principal" aria-expanded={workspaceMenuOpen} className="flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[#a855f7] transition hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500">
            <Menu className="h-6 w-6 sm:h-7 sm:w-7" strokeWidth={2.5}/><span className="text-[9px] font-bold tracking-[0.12em]">MENU</span>
          </button>
          <div className="min-w-0 lg:hidden"><Logo/><p className="mt-1 text-[10px] font-semibold uppercase tracking-widest text-primary">Centre de support</p></div>
          <div className="hidden min-w-0 lg:block"><p className="text-xs text-muted-foreground">ElooGo / Centre de support</p><h1 className="truncate text-lg font-semibold">{current.label}</h1></div>
        </div>
        <div className="flex items-center gap-2"><PlatformNotificationBell/><Button asChild variant="outline" size="sm" className="hidden sm:inline-flex"><Link to="/admin">Superadmin <ArrowUpRight className="ml-1 h-3.5 w-3.5"/></Link></Button><Button variant="ghost" size="icon" onClick={() => void signOut()} aria-label="Déconnexion" className="lg:hidden"><LogOut className="h-4 w-4"/></Button></div>
      </header>
      {workspaceMenuOpen && <div className="fixed inset-0 z-[80]">
        <button type="button" className="absolute inset-0 bg-black/40" aria-label="Fermer le menu" onClick={() => setWorkspaceMenuOpen(false)}/>
        <aside className="absolute left-0 top-0 flex h-[100dvh] w-[min(88vw,340px)] flex-col overflow-y-auto bg-background shadow-2xl">
          <div className="flex items-center justify-between border-b px-5 pb-4 pt-[max(1rem,env(safe-area-inset-top))]"><div><Logo/><p className="mt-3 text-[10px] font-bold uppercase tracking-[0.16em] text-primary">Navigation ElooGo</p></div><Button type="button" size="icon" variant="ghost" aria-label="Fermer le menu" onClick={() => setWorkspaceMenuOpen(false)}><X className="h-5 w-5"/></Button></div>
          <nav className="flex-1 space-y-1 p-3" aria-label="Espaces ElooGo">
            {access.data.admin && <Link to="/admin" onClick={() => setWorkspaceMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-muted"><ShieldAlert className="h-5 w-5 text-primary"/>Backoffice Superadmin</Link>}
            <Link to="/support" onClick={() => setWorkspaceMenuOpen(false)} className="flex items-center gap-3 rounded-xl bg-primary/10 px-3 py-3 text-sm font-semibold text-primary"><Headset className="h-5 w-5"/>Centre de support</Link>
            <Link to="/staff" onClick={() => setWorkspaceMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-muted"><Users className="h-5 w-5"/>Espace équipe</Link>
            <Link to="/app" onClick={() => setWorkspaceMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-muted"><Building2 className="h-5 w-5"/>Mes espaces ElooGo</Link>
          </nav>
          <div className="border-t p-4 text-xs text-muted-foreground">Un seul compte, plusieurs espaces de travail. Aucun besoin de vous déconnecter pour changer d’espace.</div>
        </aside>
      </div>}
      <main className="mx-auto w-full max-w-[1600px] min-w-0 flex-1 space-y-5 px-3 pb-28 pt-5 sm:px-6 sm:pt-7 lg:px-8 lg:pb-8">
        {section === "overview" && <>
          <section className="border-b pb-5"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Support ElooGo</p><h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Bonjour, équipe ElooGo.</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Toutes les demandes, conversations et correspondances sont réunies dans un espace commun. Suivez les priorités, les délais et la qualité de service.</p><div className="mt-4 flex flex-wrap gap-2"><Button onClick={() => selectSection("inbox")}>Ouvrir les demandes <ArrowUpRight className="ml-2 h-4 w-4"/></Button><Button variant="outline" onClick={() => selectSection("resources")}>Consulter les ressources</Button></div></section>
          {stats.data?.partial && <p role="status" className="border-l-2 border-amber-500 px-3 py-2 text-sm text-muted-foreground">Certaines données de synthèse sont momentanément indisponibles.</p>}
          <section><h3 className="text-sm font-semibold">Activité en cours</h3><div className="mt-3 grid grid-cols-2 gap-x-5 sm:grid-cols-4">{[{label:"Demandes entreprises",value:stats.data?.business,icon:Building2},{label:"Visiteurs à accompagner",value:stats.data?.visitors,icon:Headset},{label:"Formulaires à traiter",value:stats.data?.contacts,icon:Mail},{label:"Conversations e-mail",value:stats.data?.emails,icon:Inbox}].map(item=><div key={item.label} className="min-w-0 border-t py-4"><div className="flex items-center gap-2 text-muted-foreground"><item.icon className="h-4 w-4 shrink-0"/><p className="text-xs sm:text-sm">{item.label}</p></div><p className="mt-2 text-2xl font-semibold tabular-nums">{stats.isLoading?"—":item.value===null?"—":item.value??0}</p></div>)}</div></section>
          <section className="border-t pt-4"><h3 className="text-sm font-semibold">Accès rapides</h3><div className="mt-2 divide-y">{[{id:"inbox" as Section,title:"Demandes et conversations",description:"Entreprises, visiteurs et formulaires de contact",icon:Inbox},{id:"emails" as Section,title:"Correspondance externe",description:"Répondre aux e-mails et suivre les échanges",icon:Mail},{id:"resources" as Section,title:"Ressources de l’équipe",description:"Procédures, réponses prêtes à insérer et calendrier SLA",icon:BookOpen},{id:"operations" as Section,title:"Qualité et délais",description:"Suivi SLA, escalades et satisfaction client",icon:Activity}].map(item=><button key={item.id} onClick={()=>selectSection(item.id)} className="flex w-full items-center gap-3 py-4 text-left hover:bg-muted/30"><item.icon className="h-5 w-5 shrink-0 text-primary"/><span className="min-w-0 flex-1"><strong className="block text-sm">{item.title}</strong><span className="mt-0.5 block text-xs text-muted-foreground">{item.description}</span></span><ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground"/></button>)}</div></section>
        </>}
        {section === "inbox" && <section className="flex h-[calc(100dvh-190px)] min-h-[520px] flex-col gap-3"><div className="shrink-0"><h2 className="text-xl font-semibold">Boîte de réception</h2><p className="text-sm text-muted-foreground">Entreprises, visiteurs et demandes de contact.</p></div><div className="min-h-0 flex-1"><ElooGoSupportInbox fullScreen initialConversationId={initialConversationId} initialTab={initialInboxTab} /></div></section>}
        {section === "emails" && <section className="min-w-0"><div className="mb-4 border-b pb-3"><h2 className="text-xl font-semibold">E-mails externes</h2><p className="text-sm text-muted-foreground">Historique des correspondances et réponses envoyées depuis ElooGo.</p></div><PlatformCustomerEmailInbox initialConversationId={initialEmailConversationId} view="external"/></section>}
        {section === "mailboxes" && <section className="min-w-0"><div className="mb-4 border-b pb-3"><h2 className="text-xl font-semibold">Boîtes e-mail ElooGo</h2><p className="text-sm text-muted-foreground">Messages reçus sur les adresses officielles accessibles à votre équipe.</p></div><PlatformCustomerEmailInbox initialConversationId={initialMailboxConversationId} view="mailboxes"/></section>}
        {section === "resources" && <section className="min-w-0"><div className="mb-3 border-b pb-3"><h2 className="text-xl font-semibold">Ressources du support</h2><p className="text-sm text-muted-foreground">Documentation interne, réponses prédéfinies et calendrier de service.</p></div><SupportResources isAdmin={access.data.admin}/></section>}
        {section === "team" && <section className="min-w-0"><div className="mb-4 border-b pb-3"><h2 className="text-xl font-semibold">Équipe et départements</h2><p className="text-sm text-muted-foreground">Invitations, affectations et accès des collaborateurs.</p></div>{access.data.admin ? <PlatformStaffManager/> : <div className="py-5"><p className="font-semibold">Gestion des membres réservée à l’administrateur</p><p className="mt-1 text-sm text-muted-foreground">Un administrateur ElooGo gère les invitations et les permissions de l’équipe.</p></div>}</section>}
        {section === "identity" && <section className="min-w-0 space-y-5"><div className="border-b pb-3"><h2 className="text-xl font-semibold">Identité et signatures</h2><p className="text-sm text-muted-foreground">Identité commune des e-mails ElooGo et profil professionnel de l’agent.</p></div>{access.data.admin && <PlatformEmailBrandSettings/>}<SupportAgentProfile/></section>}
        {section === "operations" && <section className="min-w-0"><div className="mb-4 border-b pb-3"><h2 className="text-xl font-semibold">Pilotage et qualité</h2><p className="text-sm text-muted-foreground">Engagements SLA, alertes automatiques, affectations et retours clients.</p></div><SupportOperationsDashboard/></section>}
        {section === "security" && <section className="min-w-0"><div className="mb-4 border-b pb-3"><h2 className="text-xl font-semibold">Dossiers anti-phishing et sécurité e-mail</h2><p className="text-sm text-muted-foreground">Examen des alertes, demandes d’informations et suivi des restrictions. Les décisions finales restent réservées au Super Admin.</p></div><TenantEmailSecuritySupportQueue mode={access.data.securityOnly?"security":"support"}/></section>}
      </main>
    </div>
    {!access.data.securityOnly && <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Navigation inférieure du centre de support">
      <div className="grid grid-cols-5">
        {(["overview","inbox","emails","mailboxes","resources"] as Section[]).map(id=>{const item=visibleNav.find(n=>n.id===id)!;return <button key={id} type="button" onClick={()=>selectSection(id)} aria-current={section===id?"page":undefined} className={"flex min-w-0 flex-col items-center justify-center gap-1 px-1 py-2.5 text-[10px] "+(section===id?"font-semibold text-primary":"text-muted-foreground")}><item.icon className="h-[18px] w-[18px]"/><span className="max-w-full truncate">{item.short}</span></button>;})}
        <button type="button" onClick={()=>setMoreOpen(v=>!v)} aria-expanded={moreOpen} className={"flex min-w-0 flex-col items-center justify-center gap-1 px-1 py-2.5 text-[10px] "+(moreOpen||["team","identity","operations","security"].includes(section)?"font-semibold text-primary":"text-muted-foreground")}>{moreOpen?<X className="h-[18px] w-[18px]"/>:<MoreHorizontal className="h-[18px] w-[18px]"/>}<span>Plus</span></button>
      </div>
      {moreOpen&&<div className="absolute inset-x-0 bottom-full border-t bg-background px-4 pb-3 pt-2 shadow-lg"><div className="mx-auto grid max-w-xl grid-cols-3 gap-2">{visibleNav.filter(n=>["team","identity","operations","security"].includes(n.id)).map(item=><button key={item.id} onClick={()=>selectSection(item.id)} className={"flex flex-col items-center gap-1 px-2 py-3 text-xs "+(section===item.id?"font-semibold text-primary":"text-muted-foreground")}><item.icon className="h-5 w-5"/>{item.short}</button>)}</div></div>}
    </nav>}
  </div>;
}

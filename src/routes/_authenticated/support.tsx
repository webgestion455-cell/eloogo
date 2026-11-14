import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { MfaGate } from "@/components/security/MfaGate";
import { ElooGoSupportInbox } from "@/components/admin/ElooGoSupportInbox";
import { PlatformCustomerEmailInbox } from "@/components/admin/PlatformCustomerEmailInbox";
import { PlatformStaffManager } from "@/components/admin/PlatformStaffManager";
import { PlatformEmailBrandSettings } from "@/components/admin/PlatformEmailBrandSettings";
import { SupportAgentProfile } from "@/components/support/SupportAgentProfile";
import { SupportOperationsDashboard } from "@/components/support/SupportOperationsDashboard";
import { PlatformNotificationBell } from "@/components/notifications/PlatformNotificationBell";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { db } from "@/lib/db";
import { Activity, ArrowUpRight, Building2, Headset, Inbox, LayoutDashboard, LogOut, Mail, Settings2, ShieldAlert, Users } from "lucide-react";

export const Route = createFileRoute("/_authenticated/support")({
  head: () => ({ meta: [{ title: "Centre de support ElooGo" }, { name: "description", content: "Centre de support et de relation client ElooGo." }, { name: "robots", content: "noindex" }] }),
  component: () => <MfaGate><SupportWorkspace /></MfaGate>,
});

type Section = "overview" | "inbox" | "emails" | "team" | "identity" | "operations";

function SupportWorkspace() {
  const [section, setSection] = useState<Section>("overview");
  const navigate = useNavigate();
  const qc = useQueryClient();
  const access = useQuery({
    queryKey: ["platform-support-access"],
    queryFn: async () => {
      const { data: admin, error: adminError } = await db.rpc("claim_platform_admin");
      if (adminError) throw adminError;
      if (admin) return { allowed: true, admin: true };
      const { data: direct, error: directError } = await db.rpc("claim_platform_support");
      if (directError) throw directError;
      const { data: staff, error: staffError } = await db.rpc("claim_platform_staff_permission", { p_permission: "support.manage" });
      if (staffError) throw staffError;
      return { allowed: Boolean(direct || staff), admin: false };
    },
  });
  const stats = useQuery({
    queryKey: ["eloogo-support-center-stats"],
    enabled: access.data?.allowed === true,
    refetchInterval: 30000,
    queryFn: async () => {
      const client = supabase as any;
      const count = async (table: string, filters: (q: any) => any = q => q) => {
        let q = client.from(table).select("id", { count: "exact", head: true });
        q = filters(q);
        const { count: n, error } = await q;
        if (error) throw error;
        return n ?? 0;
      };
      const [business, visitors, contacts, emails] = await Promise.all([
        count("eloogo_support_conversations", q => q.neq("status", "resolved")),
        count("eloogo_public_support_conversations", q => q.neq("status", "resolved")),
        count("contact_messages", q => q.eq("handled", false)),
        count("platform_customer_email_conversations", q => q.eq("status", "open")),
      ]);
      return { business, visitors, contacts, emails };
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

  const nav: { id: Section; label: string; detail: string; icon: typeof Inbox }[] = [
    { id: "overview", label: "Vue d’ensemble", detail: "Activité et demandes à traiter", icon: LayoutDashboard },
    { id: "inbox", label: "Boîte de réception", detail: "Entreprises, visiteurs et formulaires", icon: Inbox },
    { id: "emails", label: "E-mails externes", detail: "Correspondances avec les contacts", icon: Mail },
    { id: "team", label: "Équipe & départements", detail: "Agents, invitations et accès", icon: Users },
    { id: "identity", label: "Identité du support", detail: "Identité e-mail et profil agent", icon: Settings2 },
    { id: "operations", label: "Pilotage & SLA", detail: "Délais, affectations et historique", icon: Activity },
  ];
  const current = nav.find(item => item.id === section)!;

  return <div className="min-h-[100dvh] bg-muted/30 lg:flex">
    <aside className="hidden w-72 shrink-0 border-r bg-background lg:flex lg:flex-col">
      <div className="border-b px-6 py-5"><Logo/><p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Centre de support</p><p className="mt-1 text-xs text-muted-foreground">Espace de travail de l’équipe ElooGo</p></div>
      <nav className="flex-1 space-y-1 p-3" aria-label="Navigation du centre de support">
        {nav.map(item => <button key={item.id} onClick={() => setSection(item.id)} className={"flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition " + (section === item.id ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
          <item.icon className="h-5 w-5 shrink-0"/><span className="min-w-0"><span className="block text-sm font-semibold">{item.label}</span><span className="mt-0.5 block text-[11px] opacity-75">{item.detail}</span></span>
        </button>)}
      </nav>
      <div className="space-y-1 border-t p-3"><Link to="/staff" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted"><Users className="h-4 w-4"/>Mon espace équipe</Link><Link to="/app" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted"><Building2 className="h-4 w-4"/>Mes espaces</Link><button onClick={() => void signOut()} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-muted-foreground hover:bg-muted"><LogOut className="h-4 w-4"/>Déconnexion</button></div>
    </aside>
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b bg-background/95 px-4 py-3 backdrop-blur sm:px-6">
        <div className="min-w-0 lg:hidden"><Logo/><p className="mt-1 text-[10px] font-semibold uppercase tracking-widest text-primary">Centre de support</p></div>
        <div className="hidden min-w-0 lg:block"><p className="text-xs text-muted-foreground">ElooGo / Centre de support</p><h1 className="truncate text-lg font-semibold">{current.label}</h1></div>
        <div className="flex items-center gap-2"><PlatformNotificationBell/><Button asChild variant="outline" size="sm" className="hidden sm:inline-flex"><Link to="/admin">Superadmin <ArrowUpRight className="ml-1 h-3.5 w-3.5"/></Link></Button><Button variant="ghost" size="icon" onClick={() => void signOut()} aria-label="Déconnexion" className="lg:hidden"><LogOut className="h-4 w-4"/></Button></div>
      </header>
      <nav className="grid grid-cols-3 gap-1 border-b bg-background p-2 sm:grid-cols-6 lg:hidden" aria-label="Navigation mobile du support">
        {nav.map(item => <button key={item.id} onClick={() => setSection(item.id)} className={"flex min-w-0 flex-col items-center gap-1 rounded-lg px-1 py-2 text-[10px] " + (section === item.id ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground")}><item.icon className="h-4 w-4"/><span className="w-full truncate text-center">{item.id === "overview" ? "Accueil" : item.id === "inbox" ? "Tickets" : item.id === "emails" ? "E-mails" : item.id === "team" ? "Équipe" : item.id === "identity" ? "Identité" : "Pilotage"}</span></button>)}
      </nav>
      <main className="mx-auto w-full max-w-[1600px] min-w-0 flex-1 space-y-5 p-3 pb-24 sm:p-5 lg:p-7">
        {section === "overview" && <>
          <section className="relative overflow-hidden rounded-3xl border bg-background p-5 shadow-sm sm:p-8"><div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-primary/10 blur-3xl"/><div className="relative flex flex-col justify-between gap-5 sm:flex-row sm:items-center"><div className="max-w-2xl"><span className="inline-flex items-center gap-2 rounded-full border bg-muted/50 px-3 py-1 text-xs font-semibold text-primary"><Headset className="h-3.5 w-3.5"/> SUPPORT ELOOGO</span><h2 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">Bonjour, équipe ElooGo.</h2><p className="mt-2 text-sm leading-6 text-muted-foreground sm:text-base">Toutes les demandes, conversations et correspondances sont réunies dans un espace de travail dédié. Coordonnez les réponses et gardez chaque dossier sous contrôle.</p></div><Button onClick={() => setSection("inbox")} className="shrink-0">Ouvrir la boîte de réception <ArrowUpRight className="ml-2 h-4 w-4"/></Button></div></section>
          {stats.isError && <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">Les indicateurs du support ne sont pas disponibles. Les files restent accessibles.</p>}
          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {[{label:"Demandes entreprises",value:stats.data?.business,icon:Building2},{label:"Visiteurs à accompagner",value:stats.data?.visitors,icon:Headset},{label:"Formulaires à traiter",value:stats.data?.contacts,icon:Mail},{label:"Conversations e-mail",value:stats.data?.emails,icon:Inbox}].map(item=><article key={item.label} className="rounded-2xl border bg-background p-4 sm:p-5"><item.icon className="h-5 w-5 text-primary"/><p className="mt-4 text-xs text-muted-foreground sm:text-sm">{item.label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{stats.isLoading?"—":item.value??0}</p></article>)}
          </section>
          <section className="grid gap-3 md:grid-cols-2"><button onClick={() => setSection("inbox")} className="flex items-center gap-4 rounded-2xl border bg-background p-5 text-left transition hover:border-primary/40 hover:shadow-sm"><span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary"><Inbox className="h-5 w-5"/></span><span className="min-w-0 flex-1"><strong className="block">Toutes les demandes</strong><span className="mt-1 block text-sm text-muted-foreground">Conversations entreprises, visiteurs et formulaires de contact.</span></span><ArrowUpRight className="h-4 w-4"/></button><button onClick={() => setSection("emails")} className="flex items-center gap-4 rounded-2xl border bg-background p-5 text-left transition hover:border-primary/40 hover:shadow-sm"><span className="grid h-11 w-11 place-items-center rounded-xl bg-sky-500/10 text-sky-600"><Mail className="h-5 w-5"/></span><span className="min-w-0 flex-1"><strong className="block">Correspondance externe</strong><span className="mt-1 block text-sm text-muted-foreground">Répondez aux e-mails et suivez les échanges.</span></span><ArrowUpRight className="h-4 w-4"/></button></section>
          <div className="rounded-2xl border border-primary/15 bg-primary/[0.04] p-4 text-sm text-muted-foreground">Le Centre de support ElooGo fonctionne sans portefeuille de crédits : les conversations et réponses du support ne sont pas facturées en crédits ElooGo Live.</div>
        </>}
        {section === "inbox" && <section className="flex h-[calc(100dvh-170px)] min-h-[560px] flex-col gap-3"><div className="shrink-0"><h2 className="text-xl font-semibold">Boîte de réception</h2><p className="text-sm text-muted-foreground">Une seule entrée pour les entreprises, les visiteurs et les demandes de contact.</p></div><div className="min-h-0 flex-1"><ElooGoSupportInbox fullScreen /></div></section>}
        {section === "emails" && <section className="space-y-3"><div><h2 className="text-xl font-semibold">E-mails externes</h2><p className="text-sm text-muted-foreground">Historique des correspondances et réponses envoyées depuis ElooGo.</p></div><PlatformCustomerEmailInbox/></section>}
        {section === "team" && <section className="space-y-4"><div><h2 className="text-xl font-semibold">Équipe et départements</h2><p className="text-sm text-muted-foreground">Invitations, affectations de départements et gestion des accès des collaborateurs.</p></div>{access.data.admin ? <PlatformStaffManager/> : <div className="rounded-2xl border bg-background p-5"><p className="font-semibold">Gestion des membres réservée à l’administrateur</p><p className="mt-1 text-sm text-muted-foreground">Vous pouvez traiter les conversations qui vous sont autorisées. Un administrateur ElooGo gère les invitations et les permissions de l’équipe.</p></div>}</section>}
        {section === "identity" && <section className="space-y-4"><div><h2 className="text-xl font-semibold">Identité et signatures</h2><p className="text-sm text-muted-foreground">Identité commune des e-mails ElooGo et profil professionnel de l’agent connecté.</p></div>{access.data.admin && <PlatformEmailBrandSettings/>}<SupportAgentProfile/></section>}
        {section === "operations" && <section className="space-y-4"><div><h2 className="text-xl font-semibold">Pilotage du support</h2><p className="text-sm text-muted-foreground">Surveillez les délais de réponse, les objectifs de résolution et la traçabilité des changements.</p></div><SupportOperationsDashboard/></section>}
      </main>
    </div>
  </div>;
}

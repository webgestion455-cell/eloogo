import { RegionalPrices, TemplateEditor } from "@/components/admin/AdminExtras";
import { MfaGate } from "@/components/security/MfaGate";
import { SuperAdminPasskeySettings } from "@/components/security/SuperAdminPasskeySettings";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Building2, Users, BriefcaseBusiness, Crown, Send, ShieldX, ExternalLink, Trash2, LayoutDashboard, CreditCard, Tags, LayoutTemplate, Inbox, Flag, Wrench, Check, WalletCards,
  ScrollText, Menu, X, Ban, CheckCircle2, Gift, Search, Download, ShieldCheck, Receipt, Globe2, AlertTriangle, MoreHorizontal, LogOut, RefreshCw,
  Activity, Clock3, ShieldAlert, CircleCheck, CircleX, Banknote, Timer, Radar, Palette, Mail, UserCircle2, Workflow, Truck,
} from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { setUserBan } from "@/lib/admin.functions";
import { isDomainAtRisk, isFailedInvoiceStatus, isPaymentFailureEvent, isSensitivePlatformAction, isStalePending } from "@/lib/superadmin-monitoring";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Logo } from "@/components/Logo";
import { Switch } from "@/components/ui/switch";
import { PaymentLogo } from "@/components/payments/PaymentLogos";
import { ThemeToggle, applyThemePolicy, type ThemePolicy } from "@/lib/theme";
import { SECTORS } from "@/modules/registry";
import { PlatformNotificationCenter } from "@/components/notifications/PlatformNotificationCenter";
import { PlatformStaffManager } from "@/components/admin/PlatformStaffManager";
import { ElooGoSupportInbox } from "@/components/admin/ElooGoSupportInbox";
import { PlatformCustomerEmailInbox } from "@/components/admin/PlatformCustomerEmailInbox";
import { PlatformEmailBrandSettings } from "@/components/admin/PlatformEmailBrandSettings";
import { SupportAgentProfile } from "@/components/support/SupportAgentProfile";
import { statusText, sanitizeTechnicalReferences } from "@/lib/i18n";
import { Opportunities } from "./admin-opportunites";
import { LiveMessageAdmin } from "@/components/admin/LiveMessageAdmin";
import { TenantEmailSecurityAdmin } from "@/components/admin/TenantEmailSecurityAdmin";
import { PlatformOperationsCenter } from "@/components/admin/PlatformOperationsCenter";
import { SmartDeliveryAdmin } from "@/components/admin/SmartDeliveryAdmin";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({ meta: [{ title: "Super Admin — ElooGo" }, { name: "description", content: "Administration de la plateforme ElooGo." }, { property: "og:title", content: "Super Admin — ElooGo" }, { property: "og:description", content: "Administration plateforme." }, { name: "robots", content: "noindex" }] }),
  component: () => <MfaGate><Admin /></MfaGate>,
});

type TenantRow = { id: string; name: string; slug: string; sector: string; plan_code: string; country: string | null; created_at: string; members: number; orders: number; status: string; suspended_reason: string | null; email: string | null; phone: string | null; sub_status: string | null; current_period_end: string | null; billing_cycle: string | null };
type Overview = { tenants: number; suspended: number; users: number; members: number; orders: number; records: number; domains: number; paid: number; trialing: number; past_due: number; open_messages: number;
  revenue: Record<string, number>; signups: { d: string; n: number }[]; by_plan: Record<string, number>; by_sector: Record<string, number>; by_country: Record<string, number>; list: TenantRow[] };
type UserRow = { id: string; email: string; created_at: string; last_sign_in_at: string | null; email_confirmed_at: string | null; banned_until: string | null; full_name: string | null; is_admin: boolean; is_support?: boolean; tenants: number };
type Flag = { id: string; key: string; scope: string; scope_value: string | null; enabled: boolean };

const SECTIONS = [
  { id: "overview", label: "Vue d'ensemble", icon: LayoutDashboard, group: "Pilotage" },
  { id: "monitoring", label: "Surveillance", icon: Activity, group: "Pilotage" },
  { id: "operations-center", label: "Centre des opérations", icon: Workflow, group: "Pilotage" },
  { id: "smart-delivery", label: "Smart Delivery", icon: Truck, group: "Produit" },
  { id: "tenants", label: "Entreprises", icon: Building2, group: "Gestion" },
  { id: "users", label: "Utilisateurs", icon: Users, group: "Gestion" },
  { id: "staff", label: "Équipe ElooGo", icon: Users, group: "Gestion" },
  { id: "opportunities", label: "Candidatures & partenariats", icon: BriefcaseBusiness, group: "Gestion" },
  { id: "billing", label: "Abonnements & revenus", icon: CreditCard, group: "Finance" },
  { id: "live-billing", label: "ElooGo Live · Crédits & revenus", icon: WalletCards, group: "Finance" },
  { id: "payouts", label: "Reversements", icon: Send, group: "Finance" },
  { id: "payments", label: "Moyens de paiement", icon: CreditCard, group: "Finance" },
  { id: "plans", label: "Tarifs par région", icon: Tags, group: "Finance" },
  { id: "templates", label: "Modèles de site", icon: LayoutTemplate, group: "Produit" },
  { id: "appearance", label: "Apparence globale", icon: Palette, group: "Produit" },
  { id: "flags", label: "Fonctionnalités (Feature flags)", icon: Flag, group: "Produit" },
  { id: "business-inbox", label: "Demandes des entreprises", icon: Building2, group: "Communication" },
  { id: "visitor-inbox", label: "Messages des visiteurs", icon: Globe2, group: "Communication" },
  { id: "contact-inbox", label: "Formulaires & contacts", icon: Inbox, group: "Communication" },
  { id: "outreach", label: "Correspondance externe", icon: Send, group: "Communication" },
  { id: "mailboxes", label: "Boîtes e-mail ElooGo", icon: Mail, group: "Communication" },
  { id: "email-brand", label: "Identité des communications", icon: Mail, group: "Communication" },
  { id: "email-security", label: "Confiance & anti-phishing", icon: ShieldAlert, group: "Sécurité & audit" },
  { id: "security", label: "Sécurité & authentification", icon: ShieldCheck, group: "Sécurité & audit" },
  { id: "logs", label: "Journal d'activité", icon: ScrollText, group: "Sécurité & audit" },
  { id: "maintenance", label: "Maintenance", icon: Wrench, group: "Configuration" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

const sectorName = (s: string) => SECTORS.find((x) => x.id === s)?.name ?? s;
function safeAuditValue(value: unknown): string {
  return sanitizeTechnicalReferences(String(value ?? ""), "fr")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/gi, "adresse masquée")
    .replace(/\\b[0-9a-f]{8}-[0-9a-f-]{27,}\\b/gi, "identifiant masqué")
    .replace(/\\b[0-9a-f]{12,}\\b/gi, "référence masquée")
    .replace(/\\+?\\d[\\d\\s().-]{7,}\\d/g, "coordonnée masquée")
    .slice(0, 100);
}
function safeAuditSummary(value: unknown): string {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "Détails techniques masqués";
  const entries = Object.entries(value as Record<string, unknown>).filter(([key, item]) =>
    !/(^id$|_id$|uuid|token|secret|email|phone|iban|endpoint|authorization|credential|ip_address|user_agent)/i.test(key)
    && (typeof item === "string" || typeof item === "number" || typeof item === "boolean")
  ).slice(0, 5);
  if (!entries.length) return "Détails techniques masqués";
  return entries.map(([key, item]) => `${key.replace(/_/g, " ")} : ${safeAuditValue(item)}`).join(" · ");
}
const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" }) : "—");
const SUB: Record<string, string> = { trialing: "Essai", active: "Actif", past_due: "Impayé", canceled: "Annulé" };

function csv(name: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const keys = Object.keys(rows[0]!);
  const body = [keys.join(";"), ...rows.map((r) => keys.map((k) => `"${String(r[k] ?? "").replace(/"/g, '""')}"`).join(";"))].join("\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + body], { type: "text/csv" })); a.download = name; a.click();
}

function Admin() {
  const qc = useQueryClient();
  const [tab, setTabState] = useState<SectionId>(() => {
    if (typeof window === "undefined") return "overview";
    const params = new URLSearchParams(window.location.search);
    const querySection = params.get("section") || "";
    if (["business-discussions", "business-outreach"].includes(querySection) || querySection === "communications") return "business-inbox";
    if (querySection === "site-visitors") return "visitor-inbox";
    if (querySection === "contact-forms") return "contact-inbox";
    if (SECTIONS.some((section) => section.id === querySection)) return querySection as SectionId;
    const hashSection = window.location.hash.startsWith("#admin-") ? window.location.hash.slice(7) : "";
    if (["business-discussions", "business-outreach"].includes(hashSection) || hashSection === "communications") return "business-inbox";
    if (hashSection === "site-visitors") return "visitor-inbox";
    if (hashSection === "contact-forms") return "contact-inbox";
    if (SECTIONS.some((section) => section.id === hashSection)) return hashSection as SectionId;
    const savedSection = window.localStorage.getItem("eloogo-superadmin-section") || "";
    return SECTIONS.some((section) => section.id === savedSection) ? savedSection as SectionId : "overview";
  });
  const setTab = (next: SectionId) => {
    setTabState(next);
    if (typeof window !== "undefined" && next !== tab) {
      window.history.pushState({ eloogoAdminSection: next }, "", `#admin-${next}`);
    }
  };
  useEffect(() => {
    window.localStorage.setItem("eloogo-superadmin-section", tab);
  }, [tab]);
  useEffect(() => {
    const restoreSectionFromHistory = () => {
      const hashSection = window.location.hash.startsWith("#admin-") ? window.location.hash.slice(7) : "";
      const savedSection = window.localStorage.getItem("eloogo-superadmin-section") || "";
      const restored = SECTIONS.some((section) => section.id === hashSection) ? hashSection : SECTIONS.some((section) => section.id === savedSection) ? savedSection : "overview";
      setTabState(restored as SectionId);
      setDrawer(false);
    };
    window.addEventListener("popstate", restoreSectionFromHistory);
    return () => window.removeEventListener("popstate", restoreSectionFromHistory);
  }, []);
  const [drawer, setDrawer] = useState(false);
  const [targetConversationId, setTargetConversationId] = useState<string | undefined>(() => {
    if (typeof window === "undefined") return undefined;
    const params = new URLSearchParams(window.location.search);
    const id = params.get("conversation") || params.get("contact") || undefined;
    return id && /^[0-9a-f-]{36}$/i.test(id) ? id : undefined;
  });
  const [conversationOpen, setConversationOpen] = useState(false);
  useEffect(() => {
    const onConversationState = (event: Event) => {
      const detail = (event as CustomEvent<{ open?: boolean }>).detail;
      setConversationOpen(Boolean(detail?.open));
    };
    window.addEventListener("eloogo:conversation-state", onConversationState);
    return () => window.removeEventListener("eloogo:conversation-state", onConversationState);
  }, []);
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    if (conversationOpen) document.body.style.overflow = "hidden";
    else if (document.body.style.overflow === "hidden") document.body.style.overflow = "";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [conversationOpen]);
  const [navQuery, setNavQuery] = useState("");
  const isAdmin = useQuery({ queryKey: ["is-admin"], queryFn: async () => { const { data, error } = await db.rpc("claim_platform_admin"); if (error) throw error; return Boolean(data); } });
  const ov = useQuery({ enabled: isAdmin.data === true, queryKey: ["admin-overview"], queryFn: async () => { const { data, error } = await db.rpc("admin_overview"); if (error) throw error; return data as Overview; } });
  const ps = useQuery({ enabled: isAdmin.data === true, queryKey: ["platform"], queryFn: async () => { const { data, error } = await db.from("platform_settings").select("*").eq("id", 1).single(); if (error) throw error; return data as { maintenance: boolean; maintenance_message: string | null; theme_mode: ThemePolicy }; } });

  if (isAdmin.isLoading) return <div className="grid min-h-screen place-items-center text-muted-foreground"><span className="h-6 w-6 rounded-full border-2 border-pink border-t-transparent svg-spin-fast" /></div>;
  if (!isAdmin.data) return (
    <div className="grid min-h-screen place-items-center p-6 text-center">
      <div><ShieldX className="mx-auto h-10 w-10" /><h1 className="mt-4 text-2xl font-semibold">Accès réservé</h1>
        <p className="mt-2 text-muted-foreground">Cet espace est réservé au Super Admin de la plateforme (email vérifié requis).</p>
        <Button asChild className="mt-6"><Link to="/app">Retour à mes espaces</Link></Button></div>
    </div>
  );
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-overview"] });
  const current = SECTIONS.find((s) => s.id === tab)!;
  // Do not call hooks after the loading/authorization early returns above: once the admin check resolves,
  // changing the hook count crashes the root route and displays “Cette page n’a pas pu se charger”.
  const filteredSections = SECTIONS.filter((s) => `${s.label} ${s.group}`.toLocaleLowerCase().includes(navQuery.trim().toLocaleLowerCase()));
  const badge = (id: SectionId) => id === "maintenance" && ps.data?.maintenance ? "ON" : id === "tenants" ? ov.data?.suspended || undefined : undefined;

  const nav = (
    <nav className="flex h-full min-h-0 flex-col overflow-hidden p-3 sm:p-4">
      <div className="mb-4 flex shrink-0 items-center justify-between"><Logo inverted /><button className="text-sidebar-foreground md:hidden" onClick={() => setDrawer(false)} aria-label="Fermer"><X className="h-5 w-5" /></button></div>
      <div className="mb-3 shrink-0 rounded-lg bg-sidebar-accent p-3"><p className="text-sm font-semibold text-sidebar-accent-foreground">Super Admin</p><p className="text-xs text-sidebar-foreground/60">Contrôle total de la plateforme</p></div>
      <div className="relative mb-2 shrink-0">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sidebar-foreground/40" />
        <Input value={navQuery} onChange={(e) => setNavQuery(e.target.value)} placeholder="Rechercher un module…" aria-label="Rechercher un module d’administration" className="h-9 border-sidebar-border bg-sidebar-accent pl-9 text-xs text-sidebar-foreground placeholder:text-sidebar-foreground/40" />
      </div>
      <div className="min-h-0 flex-1 space-y-0.5 overflow-x-hidden overflow-y-auto overscroll-y-contain [scrollbar-width:thin]">
        {filteredSections.map((s, i) => (
          <div key={s.id}>
            {filteredSections[i - 1]?.group !== s.group && <p className="px-3 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-widest text-sidebar-foreground/40">{s.group}</p>}
            <button onClick={() => { setTab(s.id); setDrawer(false); }} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition ${tab === s.id ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground" : "text-sidebar-foreground/80 hover:bg-sidebar-accent"}`}>
              <s.icon className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1 truncate">{s.label}</span>
              {badge(s.id) ? <span className="rounded-full bg-pink px-1.5 text-[10px] font-semibold text-pink-foreground">{badge(s.id)}</span> : null}
            </button>
          </div>
        ))}
        {filteredSections.length === 0 && <p className="px-3 py-5 text-xs text-sidebar-foreground/50">Aucun module trouvé.</p>}
      </div>
      <div className="mt-2 shrink-0 space-y-1 border-t border-sidebar-border pt-3">
        <button onClick={() => { setTab("business-inbox"); setDrawer(false); }} className="mb-2 flex w-full items-center gap-3 rounded-lg bg-sidebar-accent px-3 py-2.5 text-left text-sm font-semibold text-sidebar-accent-foreground hover:opacity-90"><Inbox className="h-4 w-4" />Messagerie & demandes</button>
        <p className="px-3 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-widest text-sidebar-foreground/40">Sécurité</p>
        <Link to="/sentinel" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent"><Radar className="h-4 w-4" />Security Sentinel</Link>
        <a href="/app?view=spaces" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent"><Building2 className="h-4 w-4" />Mes espaces</a>
        <Link to="/compte" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent"><ShieldCheck className="h-4 w-4" />Mon compte</Link>
        <ThemeToggle className="border-sidebar-border bg-transparent" />
        <button onClick={async () => { await qc.cancelQueries(); qc.clear(); const { error } = await supabase.auth.signOut({ scope: "local" }); if (error) { toast.error("La déconnexion n’a pas abouti. Réessayez."); return; } window.location.replace("/superadmin-login"); }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent"><LogOut className="h-4 w-4" />Déconnexion</button>
      </div>
    </nav>
  );


  return (
    <div data-superadmin-root className="min-h-[100dvh] min-w-0 overflow-x-clip bg-muted/30 md:flex">
      <aside className={`${conversationOpen ? "hidden" : "hidden md:sticky md:top-0 md:block"} w-64 shrink-0 bg-sidebar md:h-[100dvh]`}>{nav}</aside>
      {drawer && !conversationOpen && <div className="fixed inset-0 z-50"><button className="absolute inset-0 bg-foreground/40" onClick={() => setDrawer(false)} aria-label="Fermer" /><aside className="absolute inset-y-0 left-0 flex h-[100dvh] w-80 max-w-[min(88vw,22rem)] flex-col overflow-hidden bg-sidebar shadow-2xl animate-in slide-in-from-left">{nav}</aside></div>}
      <div className="min-w-0 flex-1">
        <header className={`sticky top-0 z-40 flex min-w-0 items-center gap-2 border-b bg-background/95 px-3 py-2.5 shadow-sm backdrop-blur sm:gap-3 sm:px-5 md:px-7 ${conversationOpen ? "hidden" : ""}`}>
          <button className="flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[#a855f7] transition hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500" onClick={() => setDrawer(true)} aria-label="Ouvrir le menu" title="Menu principal"><Menu className="h-6 w-6 sm:h-7 sm:w-7" strokeWidth={2.5}/><span className="text-[9px] font-bold tracking-[0.12em]">MENU</span></button>
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3"><Logo/><span className="inline-flex shrink-0 rounded-full bg-emerald-950 px-2 py-1 text-[9px] font-bold tracking-wide text-emerald-400 sm:px-2.5 sm:text-[10px]">ADMIN</span><div className="hidden min-w-0 border-l pl-3 min-[390px]:block"><p className="truncate text-[9px] text-muted-foreground sm:text-[10px]">{current.group}</p><p className="truncate text-xs font-semibold sm:text-sm">{current.label}</p></div></div>
          {ps.data?.maintenance && <span className="hidden rounded-full bg-warning/20 px-3 py-1 text-xs font-semibold lg:inline">Maintenance active</span>}
          <PlatformNotificationCenter onNavigateToSection={(section, conversationId) => { setTargetConversationId(conversationId); const next = ["business-discussions", "business-outreach"].includes(section as string) ? "business-inbox" : section === "site-visitors" ? "visitor-inbox" : section === "contact-forms" ? "contact-inbox" : section; setTab(next as SectionId); setDrawer(false); }} />
          <Link to="/compte" aria-label="Mon compte" title="Mon profil" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><UserCircle2 className="h-7 w-7" strokeWidth={1.8}/></Link>
        </header>
        <main key={tab} className={`app-main mx-auto min-w-0 max-w-7xl p-3 pb-28 sm:p-4 md:p-8 ${tab === "messages" ? "" : "animate-rise"} ${conversationOpen ? "!p-0 !m-0 !max-w-none" : ""}`}>
          {(ov.isError || ps.isError) && <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"><span>Une partie des données de la plateforme n’a pas pu être chargée. Vérifiez la connexion puis réessayez.</span><Button size="sm" variant="outline" onClick={() => { void ov.refetch(); void ps.refetch(); }}>Réessayer</Button></div>}
          {tab === "overview" && (ov.isError ? <div role="alert" className="rounded-2xl border bg-background p-8 text-center"><AlertTriangle className="mx-auto h-8 w-8 text-destructive" /><p className="mt-3 font-semibold">Impossible de charger la vue d’ensemble.</p><Button className="mt-4" onClick={() => void ov.refetch()}>Réessayer</Button></div> : <OverviewView o={ov.data} go={setTab} />)}
          {tab === "monitoring" && <MonitoringView maintenance={Boolean(ps.data?.maintenance)} go={setTab} />}
          {tab === "operations-center" && <PlatformOperationsCenter />}
          {tab === "smart-delivery" && <SmartDeliveryAdmin />}
          {tab === "tenants" && <TenantsView list={ov.data?.list ?? []} loading={ov.isLoading} refresh={refresh} />}
          {tab === "users" && <UsersView />}
          {tab === "staff" && <PlatformStaffManager />}
          {tab === "opportunities" && <Opportunities embedded />}
          {tab === "payouts" && <AdminPayoutsView />}
          {tab === "billing" && <BillingView o={ov.data} />}
          {tab === "live-billing" && <LiveMessageAdmin />}
          {tab === "plans" && <RegionalPrices />}
          {tab === "templates" && <TemplateEditor />}
          {tab === "appearance" && <ThemePolicyView mode={ps.data?.theme_mode ?? "both"} />}
          {tab === "flags" && <FlagsView />}
          {tab === "business-inbox" && <section className="flex min-h-[min(78dvh,860px)] min-w-0 flex-col"><header className="mb-3"><h1 className="text-xl font-semibold sm:text-2xl">Demandes des entreprises</h1><p className="mt-1 text-sm text-muted-foreground">Conversations et suivi des entreprises clientes.</p></header><div className="min-h-0 flex-1"><ElooGoSupportInbox fullScreen initialTab="business" hideTabs initialConversationId={targetConversationId}/></div></section>}
          {tab === "visitor-inbox" && <section className="flex min-h-[min(78dvh,860px)] min-w-0 flex-col"><header className="mb-3"><h1 className="text-xl font-semibold sm:text-2xl">Messages des visiteurs</h1><p className="mt-1 text-sm text-muted-foreground">Échanges provenant du site public ElooGo.</p></header><div className="min-h-0 flex-1"><ElooGoSupportInbox fullScreen initialTab="public" hideTabs initialConversationId={targetConversationId}/></div></section>}
          {tab === "contact-inbox" && <section className="flex min-h-[min(78dvh,860px)] min-w-0 flex-col"><header className="mb-3"><h1 className="text-xl font-semibold sm:text-2xl">Formulaires & contacts</h1><p className="mt-1 text-sm text-muted-foreground">Demandes transmises par les formulaires de contact.</p></header><div className="min-h-0 flex-1"><ElooGoSupportInbox fullScreen initialTab="contact" hideTabs initialConversationId={targetConversationId}/></div></section>}
          {tab === "email-brand" && <><PlatformEmailBrandSettings /><SupportAgentProfile /></>}
          {tab === "outreach" && <PlatformCustomerEmailInbox initialConversationId={targetConversationId} view="external" />}
          {tab === "mailboxes" && <PlatformCustomerEmailInbox view="mailboxes" />}
          
          {tab === "email-security" && <TenantEmailSecurityAdmin />}
          {tab === "security" && <SuperAdminPasskeySettings />}
          {tab === "logs" && <LogsView />}
          {tab === "maintenance" && <MaintenanceView ps={ps.data} />}
          {tab === "payments" && <PaymentMethodsView pm={(ps.data as { payment_methods?: Record<string, boolean> } | undefined)?.payment_methods} />}
        </main>
        <nav className={`fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden ${conversationOpen ? "hidden" : ""}`} aria-label="Navigation principale Super Admin">
          {([{id:"overview",label:"Accueil",icon:LayoutDashboard},{id:"tenants",label:"Entreprises",icon:Building2},{id:"operations-center",label:"Opérations",icon:Workflow},{id:"business-inbox",label:"Demandes",icon:Inbox}] as const).map((item) => <button key={item.id} onClick={() => setTab(item.id)} aria-current={tab === item.id ? "page" : undefined} className={`flex min-w-0 flex-col items-center gap-1 py-2.5 text-[10px] ${tab === item.id || (item.id === "business-inbox" && ["visitor-inbox","contact-inbox"].includes(tab)) ? "font-semibold text-primary" : "text-muted-foreground"}`}><item.icon className="h-5 w-5" /><span className="max-w-full truncate px-1">{item.label}</span></button>)}
          <button onClick={() => setDrawer(true)} className="flex min-w-0 flex-col items-center gap-1 py-2.5 text-[10px] text-muted-foreground"><MoreHorizontal className="h-5 w-5" /><span>Plus</span></button>
        </nav>
      </div>
    </div>
  );
}

type MonitorRows = { rows: Record<string, unknown>[]; error: string | null };

function MonitoringView({ maintenance, go }: { maintenance: boolean; go: (s: SectionId) => void }) {
  const snapshot = useQuery({
    queryKey: ["admin-monitoring"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const read = async (request: PromiseLike<{ data: unknown; error: unknown }>): Promise<MonitorRows> => {
        try {
          const result = await request;
          const data = result.data;
          return {
            rows: Array.isArray(data) ? data as Record<string, unknown>[] : data && typeof data === "object" ? [data as Record<string, unknown>] : [],
            error: result.error ? friendlyError(result.error) : null,
          };
        } catch (error) {
          return { rows: [], error: friendlyError(error) };
        }
      };
      const [payouts, invoices, paymentEvents, orders, domains, subscriptions, logs, settings] = await Promise.all([
        read(db.from("payout_requests").select("id,tenant_id,amount,currency,status,created_at,tenants(name,slug)").order("created_at", { ascending: false }).limit(500)),
        read(db.from("invoices").select("id,tenant_id,amount,currency,status,created_at,tenants(name,slug)").order("created_at", { ascending: false }).limit(500)),
        read(db.rpc("admin_monitoring_payment_events")),
        read(db.from("orders").select("id,tenant_id,status,payment_status,total,created_at,tenants(name,slug)").order("created_at", { ascending: false }).limit(500)),
        read(db.from("domains").select("id,tenant_id,hostname,status,expires_at,created_at,tenants(name,slug)").order("created_at", { ascending: false }).limit(300)),
        read(db.from("subscriptions").select("id,tenant_id,plan_code,status,current_period_end,created_at,tenants(name,slug)").order("created_at", { ascending: false }).limit(500)),
        read(db.from("platform_audit_logs").select("id,actor_id,action,details,created_at").order("created_at", { ascending: false }).limit(300)),
        read(db.from("platform_settings").select("maintenance,updated_at").eq("id", 1).single()),
      ]);
      return { checkedAt: new Date().toISOString(), payouts, invoices, paymentEvents, orders, domains, subscriptions, logs, settings };
    },
  });

  const d = snapshot.data;
  const sources = d ? [d.payouts, d.invoices, d.paymentEvents, d.orders, d.domains, d.subscriptions, d.logs, d.settings] : [];
  const failedSources = sources.filter((s) => s.error);
  const rows = (source?: MonitorRows) => source?.rows ?? [];
  const payoutRows = rows(d?.payouts);
  const invoiceRows = rows(d?.invoices);
  const eventRows = rows(d?.paymentEvents);
  const orderRows = rows(d?.orders);
  const domainRows = rows(d?.domains);
  const subscriptionRows = rows(d?.subscriptions);
  const auditRows = rows(d?.logs);
  const failedInvoices = invoiceRows.filter((r) => isFailedInvoiceStatus(r.status));
  const paymentFailures = eventRows.filter((r) => isPaymentFailureEvent(r.type));
  const pendingPayouts = payoutRows.filter((r) => ["pending", "approved", "processing"].includes(String(r.status)));
  const stalePayouts = pendingPayouts.filter((r) => isStalePending(r.created_at));
  const overduePayments = orderRows.filter((r) => /pending|unpaid|échou/i.test(String(r.payment_status ?? "")) && isStalePending(r.created_at));
  const riskyDomains = domainRows.filter((r) => isDomainAtRisk(r.status, r.expires_at));
  const pastDue = subscriptionRows.filter((r) => r.status === "past_due");
  const sensitiveLogs = auditRows.filter((r) => isSensitivePlatformAction(r.action)).slice(0, 12);
  const sourceCount = sources.length;
  const healthyCount = sourceCount - failedSources.length;
  const statusLabel = snapshot.isLoading ? "Vérification…" : failedSources.length ? "Vérification partielle" : "Sources accessibles";
  const StatusIcon = failedSources.length ? CircleX : CircleCheck;
  const alerts: { level: "critical" | "warning"; title: string; detail: string; action: string; tab: SectionId }[] = [];

  if (failedSources.length) alerts.push({ level: "critical", title: "Surveillance incomplète", detail: String(failedSources.length) + " source(s) de données n'ont pas répondu correctement. Vérifiez les permissions et la connexion.", action: "Réessayer", tab: "monitoring" });
  if (maintenance) alerts.push({ level: "warning", title: "Mode maintenance actif", detail: "L'accès public et les espaces clients peuvent être affectés.", action: "Contrôler la maintenance", tab: "maintenance" });
  if (pastDue.length) alerts.push({ level: "warning", title: pastDue.length + " abonnement(s) en impayé", detail: "Vérifiez les paiements échoués et la période de grâce.", action: "Voir les abonnements", tab: "billing" });
  if (stalePayouts.length) alerts.push({ level: "critical", title: stalePayouts.length + " reversement(s) en attente depuis 24 h ou plus", detail: "Les demandes anciennes doivent être examinées avant validation ou rejet.", action: "Traiter les reversements", tab: "payouts" });
  if (failedInvoices.length || paymentFailures.length) alerts.push({ level: "warning", title: (failedInvoices.length + paymentFailures.length) + " signal(aux) de paiement échoué", detail: "Factures et événements de paiement en échec sont regroupés ici ; vérifiez les éventuels doublons entre sources.", action: "Examiner la facturation", tab: "billing" });
  if (overduePayments.length) alerts.push({ level: "warning", title: overduePayments.length + " commande(s) avec paiement en attente depuis 24 h", detail: "Vérifiez les paiements abandonnés avant toute relance ou annulation.", action: "Voir les entreprises", tab: "tenants" });
  if (riskyDomains.length) alerts.push({ level: "warning", title: riskyDomains.length + " domaine(s) à vérifier", detail: "Domaine en attente, en erreur, non vérifié ou expirant dans les 30 jours.", action: "Examiner les domaines", tab: "tenants" });

  const sourceNames = [
    ["Reversements", d?.payouts], ["Factures", d?.invoices], ["Événements paiement", d?.paymentEvents], ["Commandes", d?.orders],
    ["Domaines", d?.domains], ["Abonnements", d?.subscriptions], ["Journal d'audit", d?.logs], ["Paramètres", d?.settings],
  ] as const;
  const fmtMoney = (amount: unknown, currency: unknown) => Number(amount ?? 0).toLocaleString("fr-FR", { maximumFractionDigits: 2 }) + " " + String(currency ?? "");
  const tenantName = (row: Record<string, unknown>) => {
    const tenant = row.tenants && typeof row.tenants === "object" ? row.tenants as Record<string, unknown> : null;
    return String(tenant?.name ?? "Entreprise non identifiée");
  };
  const fmtTime = (value: unknown) => typeof value === "string" && value ? new Date(value).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }) : "—";

  if (snapshot.isLoading) return <div className="grid min-h-64 place-items-center rounded-2xl border bg-background text-sm text-muted-foreground"><span className="flex items-center gap-2"><span className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />Vérification des indicateurs opérationnels…</span></div>;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border bg-background p-5 shadow-soft sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3"><div className="rounded-xl bg-primary/10 p-3 text-primary"><Radar className="h-6 w-6" /></div><div><p className="font-semibold">Centre de surveillance opérationnelle</p><p className="mt-1 max-w-2xl text-sm text-muted-foreground">Suivi des signaux de facturation, reversements, commandes, domaines et actions sensibles. Actualisation automatique chaque minute.</p></div></div>
          <Button variant="outline" size="sm" onClick={() => void snapshot.refetch()} disabled={snapshot.isFetching}><RefreshCw className={"mr-2 h-4 w-4 " + (snapshot.isFetching ? "animate-spin" : "")} />Actualiser</Button>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t pt-4 text-sm">
          <span className={"inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold " + (failedSources.length ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success")}><StatusIcon className="h-4 w-4" />{statusLabel}</span>
          <span className="text-muted-foreground">{healthyCount}/{sourceCount} sources consultées avec succès</span>
          <span className="inline-flex items-center gap-1 text-muted-foreground"><Clock3 className="h-3.5 w-3.5" />Dernier contrôle : {fmtTime(d?.checkedAt)}</span>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Ce contrôle vérifie l'accès aux données de l'application ; il ne remplace pas une sonde externe de disponibilité Cloudflare, des API fournisseurs ou des emails.</p>
      </section>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi icon={ShieldAlert} label="Abonnements en impayé" value={pastDue.length} hint="Statut remonté par la facturation" />
        <Kpi icon={Banknote} label="Reversements ouverts" value={pendingPayouts.length} hint={stalePayouts.length + " en attente depuis 24 h+"} />
        <Kpi icon={AlertTriangle} label="Signaux de paiement" value={failedInvoices.length + paymentFailures.length} hint="Factures et événements en échec" />
        <Kpi icon={Timer} label="Paiements de commandes en attente" value={overduePayments.length} hint="Anciennes demandes à examiner" />
      </div>

      <section className="rounded-2xl border bg-background shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4 sm:p-5"><div><h2 className="font-semibold">Alertes et actions recommandées</h2><p className="mt-1 text-xs text-muted-foreground">Alertes calculées à partir des données disponibles, sans modifier automatiquement les comptes ni les paiements.</p></div><span className="rounded-full bg-muted px-2.5 py-1 text-xs">{alerts.length} signal(aux)</span></div>
        <div className="divide-y">
          {alerts.map((alert, i) => <div key={String(alert.title) + "-" + i} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
            <span className={"grid h-10 w-10 shrink-0 place-items-center rounded-xl " + (alert.level === "critical" ? "bg-destructive/10 text-destructive" : "bg-warning/15 text-warning")}>{alert.level === "critical" ? <ShieldAlert className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}</span>
            <div className="min-w-0 flex-1"><p className="font-medium">{alert.title}</p><p className="mt-1 text-sm text-muted-foreground">{alert.detail}</p></div>
            <Button size="sm" variant="outline" onClick={() => alert.tab === "monitoring" ? void snapshot.refetch() : go(alert.tab)}>{alert.action}</Button>
          </div>)}
          {!alerts.length && <div className="p-8 text-center"><CircleCheck className="mx-auto h-8 w-8 text-success" /><p className="mt-3 font-semibold">Aucune alerte détectée dans les données consultées</p><p className="mt-1 text-sm text-muted-foreground">Les indicateurs sont recalculés automatiquement chaque minute.</p></div>}
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border bg-background shadow-soft"><div className="border-b p-4"><h2 className="font-semibold">État des sources de données</h2><p className="mt-1 text-xs text-muted-foreground">Résultat des lectures utilisées par le centre de surveillance.</p></div>
          <ul className="divide-y">{sourceNames.map(([name, source]) => <li key={name} className="flex items-center justify-between gap-3 p-3.5 text-sm"><span className="min-w-0"><span className="block font-medium">{name}</span>{source?.error && <span className="text-xs text-destructive">{source.error}</span>}</span><span className={"inline-flex shrink-0 items-center gap-1 text-xs " + (source?.error ? "text-destructive" : "text-success")}>{source?.error ? <CircleX className="h-4 w-4" /> : <CircleCheck className="h-4 w-4" />}{source?.error ? "Erreur" : "Accessible"}</span></li>)}</ul>
        </section>

        <section className="rounded-2xl border bg-background shadow-soft"><div className="border-b p-4"><h2 className="font-semibold">Activité administrative sensible</h2><p className="mt-1 text-xs text-muted-foreground">Dernières actions sensibles déjà inscrites au journal plateforme.</p></div>
          <ul className="divide-y">{sensitiveLogs.map((log, i) => <li key={String(log.id ?? i)} className="p-3.5 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-mono text-xs font-semibold">{String(log.action ?? "Action")}</span><span className="text-xs text-muted-foreground">{fmtTime(log.created_at)}</span></div><p className="mt-1 break-words text-xs text-muted-foreground">{safeAuditSummary(log.details)}</p></li>)}
            {!sensitiveLogs.length && <li className="p-6 text-center text-sm text-muted-foreground">Aucune action sensible dans les 300 dernières entrées consultées.</li>}</ul>
        </section>
      </div>

      <section className="rounded-2xl border bg-background shadow-soft"><div className="border-b p-4"><h2 className="font-semibold">Éléments à examiner</h2><p className="mt-1 text-xs text-muted-foreground">Extraits récents limités ; ce tableau n'annule ni ne relance aucun paiement.</p></div>
        <div className="grid gap-0 divide-y lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          <div className="p-4"><p className="mb-3 flex items-center gap-2 text-sm font-semibold"><Receipt className="h-4 w-4" />Factures échouées</p>
            {failedInvoices.slice(0, 8).map((row, i) => <div key={String(row.id ?? i)} className="flex items-center justify-between gap-3 border-b py-2 text-sm last:border-0"><div className="min-w-0"><p className="truncate font-medium">{tenantName(row)}</p><p className="text-xs text-muted-foreground">{String(row.status)} · {fmtTime(row.created_at)}</p></div><span className="shrink-0 font-semibold">{fmtMoney(row.amount, row.currency)}</span></div>)}
            {!failedInvoices.length && <p className="text-sm text-muted-foreground">Aucune facture échouée dans les 500 dernières factures consultées.</p>}
          </div>
          <div className="p-4"><p className="mb-3 flex items-center gap-2 text-sm font-semibold"><Activity className="h-4 w-4" />Événements de paiement en échec</p>
            {paymentFailures.slice(0, 8).map((row, i) => <div key={String(row.id ?? i)} className="flex items-center justify-between gap-3 border-b py-2 text-sm last:border-0"><div className="min-w-0"><p className="truncate font-medium">{String(row.type ?? "Événement")}</p><p className="text-xs text-muted-foreground">{fmtTime(row.created_at)}</p></div><span className="shrink-0 text-xs text-warning">À vérifier</span></div>)}
            {!paymentFailures.length && <p className="text-sm text-muted-foreground">Aucun événement de paiement en échec dans les 500 derniers événements consultés.</p>}
          </div>
        </div>
      </section>

      {riskyDomains.length > 0 && <section className="rounded-2xl border bg-background shadow-soft"><div className="border-b p-4"><h2 className="font-semibold">Domaines à surveiller</h2></div><ul className="divide-y">{riskyDomains.slice(0, 10).map((row, i) => <li key={String(row.id ?? i)} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm"><div><p className="font-medium">{String(row.hostname ?? "Domaine inconnu")}</p><p className="text-xs text-muted-foreground">{tenantName(row)} · {statusText(row.status ?? "unknown", "fr")}</p></div><span className="text-xs text-muted-foreground">Expiration : {fmtTime(row.expires_at)}</span></li>)}</ul></section>}
    </div>
  );
}

function Kpi({ icon: Icon, label, value, hint }: { icon: typeof Users; label: string; value: React.ReactNode; hint?: string }) {
  return <div className="min-w-0 rounded-2xl border bg-background p-4 shadow-soft sm:p-5"><div className="flex min-w-0 items-start justify-between gap-3"><div className="min-w-0 flex-1"><p className="text-xs leading-5 text-muted-foreground">{label}</p>{hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}</div><p className="shrink-0 text-right text-xl font-semibold tabular-nums tracking-tight sm:text-2xl">{value ?? "—"}</p></div><Icon className="mt-2 h-4 w-4 text-pink" /></div>;
}

function Bars({ data }: { data: Record<string, number> }) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map((e) => e[1]));
  if (!entries.length) return <p className="text-sm text-muted-foreground">Aucune donnée.</p>;
  return <ul className="space-y-2.5">{entries.map(([k, v]) => <li key={k} className="text-sm"><div className="flex justify-between gap-2"><span className="truncate">{k}</span><span className="font-semibold">{v}</span></div><div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-pink transition-all duration-700" style={{ width: `${(v / max) * 100}%` }} /></div></li>)}</ul>;
}

function OverviewView({ o, go }: { o?: Overview; go: (s: SectionId) => void }) {
  const rev = Object.entries(o?.revenue && typeof o.revenue === "object" ? o.revenue : {}).map(([currency, amount]) => {
    const value = Number(amount);
    if (!Number.isFinite(value)) return "";
    try {
      return new Intl.NumberFormat("fr-FR", { style: "currency", currency: currency.trim().toUpperCase(), maximumFractionDigits: 0 }).format(value);
    } catch {
      return `${value.toLocaleString("fr-FR", { maximumFractionDigits: 0 })} ${currency}`.trim();
    }
  }).filter(Boolean).join(" · ") || "—";
  const metrics = [
    { label: "Entreprises", value: o?.tenants, icon: Building2, target: "tenants" as SectionId },
    { label: "Utilisateurs", value: o?.users, icon: Users, target: "users" as SectionId },
    { label: "Revenus", value: rev, icon: WalletCards, target: "billing" as SectionId },
    { label: "Alertes", value: o ? o.past_due + o.suspended : undefined, icon: ShieldAlert, target: "monitoring" as SectionId },
  ];
  const navigation = [
    { label: "Vue générale", icon: LayoutDashboard, target: "overview" as SectionId },
    { label: "Entreprises", icon: Building2, target: "tenants" as SectionId },
    { label: "Utilisateurs et équipe", icon: Users, target: "users" as SectionId },
    { label: "Candidatures et partenariats", icon: BriefcaseBusiness, target: "opportunities" as SectionId },
    { label: "Finance et abonnements", icon: CreditCard, target: "billing" as SectionId },
    { label: "Produit et secteurs", icon: LayoutTemplate, target: "templates" as SectionId },
    { label: "Discussions avec les entreprises", icon: Building2, target: "business-discussions" as SectionId },
    { label: "Assistance aux visiteurs", icon: Inbox, target: "site-visitors" as SectionId },
    { label: "Demandes du formulaire", icon: Mail, target: "contact-forms" as SectionId },
    { label: "Correspondance externe", icon: Send, target: "outreach" as SectionId },
    { label: "Sécurité et audit", icon: ShieldCheck, target: "monitoring" as SectionId },
    { label: "Configuration", icon: Wrench, target: "maintenance" as SectionId },
  ];
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 pb-6">
      <section className="overflow-hidden rounded-b-[2rem] rounded-t-[2rem] bg-[#111827] text-white shadow-sm">
        <div className="px-4 pb-6 pt-7 sm:px-8 sm:pb-9 sm:pt-10">
          <p className="text-sm font-medium uppercase tracking-[0.08em] text-slate-400 sm:text-base">Espace de pilotage de la plateforme</p>
          <h1 className="mt-5 break-words text-3xl font-bold leading-tight tracking-tight sm:mt-8 sm:text-5xl lg:text-6xl">Vue d'ensemble</h1>
          <p className="mt-4 max-w-3xl text-sm leading-6 text-slate-400 sm:mt-5 sm:text-xl sm:leading-7">Bienvenue dans votre centre de contrôle ElooGo.</p>
        </div>
      </section>

      <section aria-label="Indicateurs globaux" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {metrics.map((metric) => (
          <button key={metric.label} onClick={() => go(metric.target)} className="flex min-h-[158px] min-w-0 flex-col rounded-[1.35rem] border-2 border-slate-200 bg-white p-3.5 text-left text-slate-700 shadow-sm transition hover:border-slate-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500 min-[400px]:min-h-[175px] min-[400px]:p-4 sm:min-h-[220px] sm:rounded-[1.65rem] sm:p-7">
            <span className="flex w-full items-center justify-between gap-2">
              <metric.icon className="h-7 w-7 shrink-0 text-slate-600" strokeWidth={2.2} />
              <span className="text-sm text-slate-500 sm:text-lg">Global</span>
            </span>
            <span className="mt-5 block break-words text-3xl font-bold leading-tight text-slate-950 sm:mt-9 sm:text-5xl">{metric.value === undefined ? "—" : typeof metric.value === "number" ? metric.value.toLocaleString("fr-FR") : metric.value}</span>
            <span className="mt-auto break-words pt-4 text-sm text-slate-600 min-[400px]:text-base sm:pt-6 sm:text-xl">{metric.label}</span>
          </button>
        ))}
      </section>

      <section className="min-w-0 rounded-[1.4rem] border-2 border-slate-200 bg-white p-4 text-slate-700 shadow-sm sm:rounded-[1.8rem] sm:p-8">
        <h2 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Santé de la plateforme</h2>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-base text-slate-600 sm:text-xl">Surveillance technique</p>
          <span className="rounded-full bg-emerald-100 px-4 py-2 text-sm font-semibold text-emerald-700 sm:text-base">À connecter</span>
        </div>
        <div className="mt-5 h-3 rounded-full bg-slate-100" />
        <p className="mt-5 text-base leading-7 text-slate-600 sm:text-xl">Les indicateurs seront alimentés par les données réelles, sans chiffres fictifs.</p>
      </section>

      <section className="min-w-0 rounded-[1.4rem] border-2 border-slate-200 bg-white p-4 text-slate-900 shadow-sm sm:rounded-[1.8rem] sm:p-8">
        <h2 className="mb-5 text-2xl font-bold tracking-tight sm:mb-7 sm:text-3xl">Navigation principale</h2>
        <div className="divide-y divide-slate-100">
          {navigation.map((item) => (
            <button key={item.label} onClick={() => go(item.target)} className="flex min-h-[58px] w-full min-w-0 items-center gap-3 py-3 text-left transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pink-500 sm:min-h-[76px] sm:gap-5 sm:py-4">
              <item.icon className="h-7 w-7 shrink-0 text-slate-500" strokeWidth={2} />
              <span className="min-w-0 flex-1 break-words text-base text-slate-950 sm:text-2xl">{item.label}</span>
              <span aria-hidden="true" className="pr-1 text-3xl font-light text-slate-400">›</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function TenantsView({ list, loading, refresh }: { list: TenantRow[]; loading: boolean; refresh: () => void }) {
  const [q, setQ] = useState(""); const [sector, setSector] = useState(""); const [status, setStatus] = useState(""); const [open, setOpen] = useState<TenantRow | null>(null);
  const rows = useMemo(() => list.filter((t) => (t.name + t.slug + (t.email ?? "")).toLowerCase().includes(q.toLowerCase()) && (!sector || t.sector === sector) && (!status || t.status === status)), [list, q, sector, status]);
  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_160px_160px_auto]">
        <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Rechercher" placeholder="Nom, adresse, email…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" /></div>
        <select aria-label="Secteur" className="h-10 rounded-md border bg-background px-2 text-sm" value={sector} onChange={(e) => setSector(e.target.value)}><option value="">Tous les secteurs</option>{SECTORS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <select aria-label="Statut" className="h-10 rounded-md border bg-background px-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Tous les statuts</option><option value="active">Actives</option><option value="suspended">Suspendues</option></select>
        <Button variant="outline" onClick={() => csv("entreprises.csv", rows)}><Download className="mr-2 h-4 w-4" />CSV</Button>
      </div>
      <div className="grid gap-3 md:hidden">
        {rows.map((t) => <button key={t.id} onClick={() => setOpen(t)} className="rounded-2xl border bg-background p-4 text-left"><div className="flex items-center justify-between gap-2"><p className="truncate font-semibold">{t.name}</p><StatusPill s={t.status} /></div><p className="mt-1 text-xs text-muted-foreground">{sectorName(t.sector)} · {t.plan_code} · {t.country ?? "—"}</p></button>)}
      </div>
      <div className="hidden overflow-hidden rounded-2xl border bg-background md:block">
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground"><tr>{["Entreprise", "Secteur", "Plan", "Abonnement", "Membres", "Créée le", "Statut", ""].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
          <tbody>{rows.map((t) => (
            <tr key={t.id} className="cursor-pointer border-t hover:bg-muted/40" onClick={() => setOpen(t)}>
              <td className="px-4 py-3"><p className="font-medium">{t.name}</p><p className="text-xs text-muted-foreground">/s/{t.slug}</p></td>
              <td className="px-4 py-3">{sectorName(t.sector)}</td><td className="px-4 py-3 capitalize">{t.plan_code}</td>
              <td className="px-4 py-3">{SUB[t.sub_status ?? ""] ?? "—"}<p className="text-xs text-muted-foreground">{fmtDate(t.current_period_end)}</p></td>
              <td className="px-4 py-3">{t.members}</td><td className="px-4 py-3">{fmtDate(t.created_at)}</td><td className="px-4 py-3"><StatusPill s={t.status} /></td>
              <td className="px-4 py-3"><a href={`/s/${t.slug}`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} aria-label="Voir le site"><ExternalLink className="h-4 w-4" /></a></td>
            </tr>))}
            {!rows.length && <tr><td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">{loading ? "Chargement…" : "Aucune entreprise."}</td></tr>}
          </tbody>
        </table></div>
      </div>
      {open && <TenantDrawer t={open} onClose={() => setOpen(null)} refresh={() => { refresh(); setOpen(null); }} />}
    </div>
  );
}

function StatusPill({ s }: { s: string }) {
  return <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${s === "suspended" ? "bg-destructive/15 text-destructive" : "bg-success/15 text-success"}`}>{s === "suspended" ? "Suspendue" : "Active"}</span>;
}

function TenantDrawer({ t, onClose, refresh }: { t: TenantRow; onClose: () => void; refresh: () => void }) {
  const [reason, setReason] = useState(t.suspended_reason ?? ""); const [plan, setPlan] = useState(t.plan_code === "essentiel" ? "pro" : t.plan_code); const [days, setDays] = useState(30); const [confirm, setConfirm] = useState("");
  async function run(p: PromiseLike<{ error: unknown }>, ok: string) { const { error } = await p; if (error) toast.error(friendlyError(error)); else { toast.success(ok); refresh(); } }
  return (
    <div className="fixed inset-0 z-50">
      <button className="absolute inset-0 bg-foreground/40" onClick={onClose} aria-label="Fermer" />
      <aside className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col overflow-y-auto bg-background shadow-deep animate-in slide-in-from-right">
        <div className="flex items-start justify-between gap-3 border-b p-5"><div className="min-w-0"><p className="truncate text-lg font-semibold">{t.name}</p><p className="text-xs text-muted-foreground">{sectorName(t.sector)} · /s/{t.slug}</p></div><button onClick={onClose} aria-label="Fermer"><X className="h-5 w-5" /></button></div>
        <div className="space-y-6 p-5 text-sm">
          <dl className="grid grid-cols-2 gap-3">{[["Plan", t.plan_code], ["Abonnement", SUB[t.sub_status ?? ""] ?? "—"], ["Échéance", fmtDate(t.current_period_end)], ["Cycle", t.billing_cycle === "yearly" ? "Annuel" : "Mensuel"], ["Membres", t.members], ["Commandes", t.orders], ["Email", t.email ?? "—"], ["Téléphone", t.phone ?? "—"], ["Pays", t.country ?? "—"], ["Créée le", fmtDate(t.created_at)]].map(([k, v]) => <div key={k as string} className="min-w-0 rounded-lg bg-muted p-2.5"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="truncate font-medium">{v as string}</dd></div>)}</dl>
          <a href={`/s/${t.slug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 underline"><ExternalLink className="h-4 w-4" />Ouvrir le site public</a>
          <section className="space-y-2 rounded-xl border p-4"><p className="flex items-center gap-2 font-semibold"><Gift className="h-4 w-4 text-pink" />Offrir ou prolonger un plan</p>
            <div className="grid grid-cols-2 gap-2"><select aria-label="Plan" className="h-10 rounded-md border bg-background px-2" value={plan} onChange={(e) => setPlan(e.target.value)}><option value="essentiel">Essentiel</option><option value="pro">Pro</option><option value="business">Business</option></select>
              <Input aria-label="Durée en jours" type="number" min={1} max={3660} value={days} onChange={(e) => setDays(Number(e.target.value))} /></div>
            <p className="text-xs text-muted-foreground">Durée en jours. Le plan est activé immédiatement, sans paiement.</p>
            <Button className="w-full" onClick={() => run(db.rpc("admin_grant_plan", { p_tenant: t.id, p_plan: plan, p_days: days }), "Plan activé")}>Activer le plan</Button></section>
          <section className="space-y-2 rounded-xl border p-4">
            {t.status === "suspended" ? <><p className="font-semibold">Entreprise suspendue</p><p className="text-muted-foreground">{t.suspended_reason || "Aucun motif."}</p><Button className="w-full" onClick={() => run(db.rpc("admin_set_tenant_status", { p_tenant: t.id, p_status: "active", p_reason: "" }), "Entreprise réactivée")}><CheckCircle2 className="mr-2 h-4 w-4" />Réactiver</Button></> : <>
              <p className="flex items-center gap-2 font-semibold"><Ban className="h-4 w-4" />Suspendre</p><p className="text-xs text-muted-foreground">Le site public passe hors ligne, le dashboard est bloqué et plus aucune commande n'est acceptée.</p>
              <Input aria-label="Motif" placeholder="Motif (visible par l'entreprise)" value={reason} onChange={(e) => setReason(e.target.value)} />
              <Button variant="outline" className="w-full border-destructive/50 text-destructive" onClick={() => run(db.rpc("admin_set_tenant_status", { p_tenant: t.id, p_status: "suspended", p_reason: reason }), "Entreprise suspendue")}>Suspendre l'entreprise</Button></>}
          </section>
          <section className="space-y-2 rounded-xl border border-destructive/40 p-4"><p className="font-semibold text-destructive">Supprimer définitivement</p><p className="text-xs text-muted-foreground">Toutes les données sont effacées. Tapez <b>{t.slug}</b> pour confirmer.</p>
            <Input aria-label="Confirmation" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            <Button variant="destructive" className="w-full" disabled={confirm !== t.slug} onClick={() => run(db.rpc("admin_delete_tenant", { p_tenant: t.id }), "Entreprise supprimée")}><Trash2 className="mr-2 h-4 w-4" />Supprimer</Button></section>
        </div>
      </aside>
    </div>
  );
}

function UsersView() {
  const qc = useQueryClient(); const ban = useServerFn(setUserBan); const [q, setQ] = useState("");
  const users = useQuery({ queryKey: ["admin-users"], queryFn: async () => { const { data, error } = await db.rpc("admin_users"); if (error) throw error; return data as UserRow[]; } });
  const rows = (users.data ?? []).filter((u) => (u.email + (u.full_name ?? "")).toLowerCase().includes(q.toLowerCase()));
  const banned = (u: UserRow) => Boolean(u.banned_until && new Date(u.banned_until) > new Date());
  async function toggleBan(u: UserRow) { try { await ban({ data: { userId: u.id, banned: !banned(u) } }); toast.success(banned(u) ? "Compte réactivé" : "Compte suspendu"); qc.invalidateQueries({ queryKey: ["admin-users"] }); } catch { toast.error("Action impossible."); } }
  async function toggleAdmin(u: UserRow) { const { error } = await db.rpc("admin_set_admin", { p_user: u.id, p_on: !u.is_admin }); if (error) toast.error(friendlyError(error)); else { toast.success("Rôle admin mis à jour"); qc.invalidateQueries({ queryKey: ["admin-users"] }); } }
  async function toggleSupport(u: UserRow) { const { error } = await db.rpc("admin_set_support", { p_user: u.id, p_on: !u.is_support }); if (error) toast.error(friendlyError(error)); else { toast.success("Rôle support mis à jour"); qc.invalidateQueries({ queryKey: ["admin-users"] }); } }
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Rechercher" placeholder="Email ou nom…" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} /></div><Button variant="outline" onClick={() => csv("utilisateurs.csv", rows)}><Download className="mr-2 h-4 w-4" />CSV</Button></div>
      <ul className="divide-y rounded-2xl border bg-background">
        {rows.map((u) => (
          <li key={u.id} className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div className="min-w-0"><p className="flex flex-wrap items-center gap-2 font-medium"><span className="truncate">{u.email}</span>{u.is_admin && <span className="rounded-full bg-pink/15 px-2 text-[11px] font-semibold text-pink">Admin</span>}{u.is_support && <span className="rounded-full bg-sky-500/10 px-2 text-[11px] font-semibold text-sky-700">Support</span>}{banned(u) && <span className="rounded-full bg-destructive/15 px-2 text-[11px] font-semibold text-destructive">Suspendu</span>}{!u.email_confirmed_at && <span className="rounded-full bg-muted px-2 text-[11px]">Non vérifié</span>}</p>
              <p className="text-xs text-muted-foreground">{u.full_name ?? "—"} · {u.tenants} espace(s) · inscrit le {fmtDate(u.created_at)} · dernière connexion {fmtDate(u.last_sign_in_at)}</p></div>
            <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => toggleAdmin(u)}>{u.is_admin ? "Retirer admin" : "Nommer admin"}</Button><Button size="sm" variant="outline" onClick={() => toggleSupport(u)}>{u.is_support ? "Retirer support" : "Nommer support"}</Button><Button size="sm" variant={banned(u) ? "default" : "outline"} className={banned(u) ? "" : "text-destructive"} onClick={() => toggleBan(u)}>{banned(u) ? "Réactiver" : "Suspendre"}</Button></div>
          </li>
        ))}
        {!rows.length && <li className="p-10 text-center text-muted-foreground">{users.isLoading ? "Chargement…" : "Aucun utilisateur."}</li>}
      </ul>
    </div>
  );
}

function BillingView({ o }: { o?: Overview }) {
  const inv = useQuery({ queryKey: ["admin-invoices"], queryFn: async () => (await db.from("invoices").select("*, tenants(name)").order("created_at", { ascending: false }).limit(300)).data as { id: string; amount: number; currency: string; status: string; created_at: string; tenants: { name: string } | null }[] });
  const subs = (o?.list ?? []).filter((t) => t.sub_status && t.sub_status !== "active" || t.plan_code !== "essentiel");
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Kpi icon={Crown} label="Payants actifs" value={o?.paid} /><Kpi icon={Gift} label="En essai" value={o?.trialing} /><Kpi icon={AlertTriangle} label="Impayés (grâce)" value={o?.past_due} /><Kpi icon={Receipt} label="Factures" value={inv.data?.length} /></div>
      <div className="rounded-2xl border bg-background"><p className="border-b p-4 font-semibold">Abonnements</p>
        <ul className="divide-y">{subs.map((t) => <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm"><span className="min-w-0 truncate font-medium">{t.name}</span><span className="text-muted-foreground"><span className="capitalize">{t.plan_code}</span> · {SUB[t.sub_status ?? ""] ?? "—"} · échéance {fmtDate(t.current_period_end)}</span></li>)}{!subs.length && <li className="p-8 text-center text-muted-foreground">Aucun abonnement payant.</li>}</ul></div>
      <div className="rounded-2xl border bg-background"><div className="flex items-center justify-between border-b p-4"><p className="font-semibold">Factures</p><Button size="sm" variant="outline" onClick={() => csv("factures.csv", (inv.data ?? []).map((i) => ({ date: i.created_at, entreprise: i.tenants?.name, montant: i.amount, devise: i.currency, statut: statusText(i.status, "fr") })))}><Download className="mr-2 h-4 w-4" />CSV</Button></div>
        <ul className="divide-y">{inv.data?.map((i) => <li key={i.id} className="flex flex-wrap justify-between gap-2 p-4 text-sm"><span className="min-w-0 truncate">{i.tenants?.name ?? "—"} · {fmtDate(i.created_at)}</span><span className="font-semibold">{i.amount} {i.currency} · {statusText(i.status, "fr")}</span></li>)}{inv.data?.length === 0 && <li className="p-8 text-center text-muted-foreground">Aucune facture.</li>}</ul></div>
    </div>
  );
}

function FlagsView() {
  const qc = useQueryClient(); const [nf, setNf] = useState({ key: "", scope: "global", scope_value: "" });
  const flags = useQuery({ queryKey: ["flags"], queryFn: async () => (await db.from("feature_flags").select("*").order("key")).data as Flag[] });
  const inv = () => qc.invalidateQueries({ queryKey: ["flags"] });
  async function add() { if (!nf.key.trim()) return; const { error } = await db.from("feature_flags").insert({ key: nf.key.trim(), scope: nf.scope, scope_value: nf.scope === "global" ? null : nf.scope_value || null }); if (error) toast.error(friendlyError(error)); else { setNf({ key: "", scope: "global", scope_value: "" }); inv(); } }
  return (
    <div className="rounded-2xl border bg-background p-5">
      <p className="text-sm text-muted-foreground">Activez une fonctionnalité pour toute la plateforme, un plan, un secteur ou une seule entreprise.</p>
      <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_140px_1fr_auto]">
        <Input aria-label="Clé" placeholder="Clé (ex. delivery.live_tracking)" value={nf.key} onChange={(e) => setNf({ ...nf, key: e.target.value })} />
        <select aria-label="Portée" className="h-10 rounded-md border bg-background px-2 text-sm" value={nf.scope} onChange={(e) => setNf({ ...nf, scope: e.target.value })}><option value="global">Global</option><option value="plan">Plan</option><option value="sector">Secteur</option><option value="tenant">Entreprise</option></select>
        <Input aria-label="Valeur" disabled={nf.scope === "global"} placeholder="pro, restaurant, slug…" value={nf.scope_value} onChange={(e) => setNf({ ...nf, scope_value: e.target.value })} />
        <Button onClick={add}>Ajouter</Button>
      </div>
      <ul className="mt-5 divide-y">{flags.data?.map((f) => (
        <li key={f.id} className="flex items-center justify-between gap-3 py-3 text-sm"><div className="min-w-0"><p className="truncate font-mono">{f.key}</p><p className="text-xs text-muted-foreground">{f.scope}{f.scope_value ? ` · ${f.scope_value}` : ""}</p></div>
          <div className="flex items-center gap-2"><Switch checked={f.enabled} onCheckedChange={async () => { await db.from("feature_flags").update({ enabled: !f.enabled }).eq("id", f.id); inv(); }} /><Button size="icon" variant="ghost" aria-label="Supprimer" onClick={async () => { await db.from("feature_flags").delete().eq("id", f.id); inv(); }}><Trash2 className="h-4 w-4" /></Button></div></li>))}
        {flags.data?.length === 0 && <li className="py-6 text-center text-muted-foreground">Aucun flag.</li>}</ul>
    </div>
  );
}

function MessagesView({ initialTab, initialConversationId, startNewConversation = false, conversationOpen = false }: { initialTab: "business" | "public" | "contact"; initialConversationId?: string; startNewConversation?: boolean; conversationOpen?: boolean }) {
  const titles = { business: startNewConversation ? "Prise de contact avec une entreprise" : "Discussions avec les entreprises", public: "Assistance aux visiteurs du site", contact: "Demandes du formulaire de contact" };
  const descriptions = { business: startNewConversation ? "Initiez un échange officiel avec une entreprise. Les réponses seront ensuite suivies dans les discussions entreprises." : "Échanges privés entrants et sortants avec les entreprises.", public: "Questions reçues depuis le widget public du site ElooGo.", contact: "Demandes reçues via le formulaire officiel de contact." };
  return <section className={`flex min-h-[min(78dvh,860px)] min-w-0 flex-col ${conversationOpen ? "gap-0" : "gap-3"}`}>{!conversationOpen && <header className="min-w-0"><h1 className="text-xl font-semibold sm:text-2xl">{titles[initialTab]}</h1><p className="mt-1 text-sm text-muted-foreground">{descriptions[initialTab]}</p></header>}<div className="min-h-0 flex-1"><ElooGoSupportInbox fullScreen hideTabs initialTab={initialTab} initialConversationId={initialConversationId} startNewConversation={startNewConversation} /></div></section>;
}

function LogsView() {
  const logs = useQuery({ queryKey: ["platform-logs"], queryFn: async () => (await db.from("platform_audit_logs").select("*").order("created_at", { ascending: false }).limit(300)).data as { id: number; action: string; details: Record<string, unknown>; created_at: string }[] });
  return (
    <ul className="divide-y rounded-2xl border bg-background">{logs.data?.map((l) => <li key={l.id} className="grid gap-1 p-4 text-sm sm:grid-cols-[180px_minmax(0,1fr)]"><span className="text-xs text-muted-foreground">{new Date(l.created_at).toLocaleString("fr-FR")}</span><div className="min-w-0"><p className="font-mono font-medium">{l.action}</p><p className="break-words text-xs text-muted-foreground">{safeAuditSummary(l.details)}</p></div></li>)}
      {logs.data?.length === 0 && <li className="p-10 text-center text-muted-foreground">Aucune action enregistrée.</li>}</ul>
  );
}

const PM = [
  { id: "stripe", label: "Stripe", desc: "Cartes bancaires · abonnements et domaines", logo: "card" },
  { id: "paypal", label: "PayPal", desc: "Compte PayPal ou carte · abonnements et domaines", logo: "paypal" },
  { id: "fedapay", label: "FedaPay", desc: "MTN MoMo, Moov, Orange, Wave… · abonnements, domaines et crédits Live", logo: "mobile_money" },
] as const;
function PaymentMethodsView({ pm }: { pm?: Record<string, boolean> }) {
  const qc = useQueryClient();
  const cur = {
    stripe: pm?.["stripe"] === undefined ? pm?.["card"] !== false : pm["stripe"] === true,
    paypal: pm?.["paypal"] !== false,
    fedapay: pm?.["fedapay"] === undefined ? pm?.["mobile_money"] !== false : pm["fedapay"] === true,
  };
  async function toggle(id: keyof typeof cur, on: boolean) {
    const { error } = await db.from("platform_settings").update({ payment_methods: { ...(pm ?? {}), [id]: on }, updated_at: new Date().toISOString() }).eq("id", 1);
    if (error) toast.error(friendlyError(error)); else { toast.success(on ? "Prestataire activé" : "Prestataire désactivé"); qc.invalidateQueries({ queryKey: ["platform"] }); qc.invalidateQueries({ queryKey: ["payment-page-config"] }); }
  }
  return (
    <div className="space-y-3 rounded-2xl border bg-background p-4 sm:p-6">
      <div><p className="font-semibold">Prestataires de paiement</p><p className="text-sm text-muted-foreground">Chaque commande est indépendante. Un prestataire masqué est également refusé côté serveur.</p></div>
      {PM.map((m) => (
        <div key={m.id} className="flex min-w-0 items-center gap-3 rounded-xl border p-3 sm:gap-4 sm:p-4">
          <PaymentLogo method={m.logo} className="h-10 w-14 shrink-0" />
          <div className="min-w-0 flex-1"><p className="font-medium">{m.label}</p><p className="text-xs text-muted-foreground">{m.desc}</p></div>
          <span className={`hidden text-xs sm:inline ${cur[m.id] ? "text-success" : "text-muted-foreground"}`}>{cur[m.id] ? "Activé" : "Désactivé"}</span>
          <Switch aria-label={`Activer ${m.label}`} checked={cur[m.id]} onCheckedChange={(v) => toggle(m.id, v)} />
        </div>
      ))}
    </div>
  );
}

function ThemePolicyView({ mode: currentMode }: { mode: ThemePolicy }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<ThemePolicy>(currentMode);
  const [saving, setSaving] = useState(false);

  useEffect(() => setMode(currentMode), [currentMode]);

  const options: { id: ThemePolicy; title: string; description: string }[] = [
    { id: "light", title: "Clair uniquement", description: "Impose une interface claire sur tous les espaces et sites publics." },
    { id: "dark", title: "Sombre uniquement", description: "Impose une interface sombre sur toute la plateforme." },
    { id: "both", title: "Les deux modes", description: "Laisse chaque utilisateur choisir clair, sombre ou le thème système." },
  ];

  async function save() {
    setSaving(true);
    const { error } = await db.rpc("admin_set_platform_theme_mode", { p_mode: mode });
    setSaving(false);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    applyThemePolicy(mode);
    await qc.invalidateQueries({ queryKey: ["platform"] });
    toast.success(mode === "both" ? "Les deux thèmes sont disponibles sur toute la plateforme." : `Le mode ${mode === "light" ? "clair" : "sombre"} est maintenant imposé partout.`);
  }

  return (
    <section className="space-y-5 rounded-2xl border bg-background p-5 sm:p-6">
      <div>
        <div className="flex items-center gap-2"><Palette className="h-5 w-5 text-pink" /><h2 className="text-lg font-semibold">Politique d’apparence de la plateforme</h2></div>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">Ce réglage est global : il s’applique au site ElooGo, aux espaces Super Admin et entreprises, ainsi qu’aux sites publics. Il ne modifie ni les couleurs de marque ni les contenus des entreprises.</p>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {options.map((option) => (
          <button key={option.id} type="button" aria-pressed={mode === option.id} onClick={() => setMode(option.id)}
            className={`rounded-xl border p-4 text-left transition ${mode === option.id ? "border-pink bg-pink/5 ring-2 ring-pink/20" : "border-border hover:border-foreground/30"}`}>
            <span className="flex items-center justify-between gap-2 font-semibold text-foreground">{option.title}<span className={`grid h-4 w-4 place-items-center rounded-full border ${mode === option.id ? "border-pink bg-pink text-white" : "border-muted-foreground/40"}`}>{mode === option.id ? <Check className="h-3 w-3" /> : null}</span></span>
            <span className="mt-2 block text-sm leading-5 text-muted-foreground">{option.description}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-xs text-muted-foreground">Les sessions ouvertes synchronisent la règle automatiquement, généralement en moins de 30 secondes.</p>
        <Button onClick={() => void save()} disabled={saving || mode === currentMode}>{saving ? "Enregistrement…" : "Appliquer à tout ElooGo"}</Button>
      </div>
    </section>
  );
}

function MaintenanceView({ ps }: { ps?: { maintenance: boolean; maintenance_message: string | null } }) {
  const qc = useQueryClient(); const [msg, setMsg] = useState<string | null>(null);
  async function save(on: boolean) { const { error } = await db.from("platform_settings").update({ maintenance: on, maintenance_message: msg ?? ps?.maintenance_message ?? null, updated_at: new Date().toISOString() }).eq("id", 1); if (error) toast.error(friendlyError(error)); else { toast.success(on ? "Maintenance activée" : "Maintenance enregistrée"); qc.invalidateQueries({ queryKey: ["platform"] }); } }
  return (
    <div className="space-y-4 rounded-2xl border bg-background p-6">
      <div className="flex items-center justify-between gap-4"><div><p className="font-semibold">Mode maintenance</p><p className="text-sm text-muted-foreground">Bloque l'accès au site ElooGo, aux dashboards et aux sites des entreprises. Les Super Admins et la page de connexion restent accessibles.</p></div><Switch checked={Boolean(ps?.maintenance)} onCheckedChange={save} /></div>
      <div className="space-y-1.5"><label className="text-sm font-medium" htmlFor="mm">Message affiché aux visiteurs</label><Input id="mm" placeholder="Ex. Mise à jour en cours, retour prévu à 14 h." value={msg ?? ps?.maintenance_message ?? ""} onChange={(e) => setMsg(e.target.value)} /></div>
      <Button variant="outline" onClick={() => save(Boolean(ps?.maintenance))}>Enregistrer le message</Button>
    </div>
  );
}


/* ===== GESTION DES REVERSEMENTS / PAYOUTS SUPER ADMIN ===== */
function AdminPayoutsView() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<"all" | "pending" | "processing" | "completed" | "rejected">("pending");
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [refInput, setRefInput] = useState("");
  const [reasonInput, setReasonInput] = useState("");
  const [saving, setSaving] = useState(false);

  const payouts = useQuery({
    queryKey: ["admin-payouts"],
    queryFn: async () => {
      const { data, error } = await db
        .from("payout_requests")
        .select("*, tenants(name, slug, currency)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const list = (payouts.data ?? []).filter((p: any) => {
    if (filter === "all") return true;
    if (filter === "processing") return p.status === "approved" || p.status === "processing";
    return p.status === filter;
  });

  const pendingCount = (payouts.data ?? []).filter((p: any) => p.status === "pending").length;
  const completedByCurrency = Object.entries((payouts.data ?? [])
    .filter((p: any) => p.status === "completed")
    .reduce((totals: Record<string, number>, p: any) => {
      const currency = String(p.currency || "—");
      totals[currency] = (totals[currency] ?? 0) + Number(p.amount);
      return totals;
    }, {}))
    .map(([currency, amount]) => `${Number(amount).toLocaleString("fr-FR")} ${currency}`)
    .join(" · ") || "0";

  async function completePayout(p: any) {
    if (!refInput.trim()) return toast.error("Veuillez renseigner la référence de transaction bancaire ou Mobile Money.");
    setSaving(true);
    try {
      const { error } = await db.rpc("admin_complete_payout", { p_payout: p.id, p_reference: refInput.trim() });
      if (error) throw error;
      toast.success("Demande marquée comme virée avec succès !");
      setProcessingId(null);
      setRefInput("");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-payouts"] }),
        qc.invalidateQueries({ queryKey: ["admin-overview"] }),
        qc.invalidateQueries({ queryKey: ["platform-logs"] }),
      ]);
    } catch (e: any) {
      toast.error(friendlyError(e));
    } finally {
      setSaving(false);
    }
  }

  async function rejectPayout(p: any) {
    if (!reasonInput.trim()) return toast.error("Veuillez renseigner le motif du refus.");
    setSaving(true);
    try {
      const { error } = await db.rpc("admin_reject_payout", { p_payout: p.id, p_reason: reasonInput.trim() });
      if (error) throw error;
      toast.success("Demande rejetée.");
      setRejectingId(null);
      setReasonInput("");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-payouts"] }),
        qc.invalidateQueries({ queryKey: ["admin-overview"] }),
        qc.invalidateQueries({ queryKey: ["platform-logs"] }),
      ]);
    } catch (e: any) {
      toast.error(friendlyError(e));
    } finally {
      setSaving(false);
    }
  }

  function exportPayoutsCsv() {
    csv(
      `payouts-eloogo-${new Date().toISOString().slice(0, 10)}.csv`,
      (payouts.data ?? []).map((p: any) => ({
        Date: p.created_at,
        Entreprise: p.tenants?.name ?? "Entreprise non identifiée",
        Montant: p.amount,
        Devise: p.currency,
        Méthode: p.method,
        Opérateur: p.recipient_operator ?? p.bank_name ?? "",
        Coordonnées: p.recipient_phone ?? p.bank_iban ?? "",
        Bénéficiaire: p.recipient_name,
        Statut: p.status,
        Référence: p.reference ?? "",
        Motif_Rejet: p.rejection_reason ?? "",
      }))
    );
  }

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border bg-card p-5">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Demandes en attente</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-amber-500">{pendingCount}</p>
          <p className="mt-1 text-xs text-muted-foreground">À traiter et virer aux entreprises</p>
        </div>
        <div className="rounded-2xl border bg-card p-5">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Total déjà viré</p>
          <p className="mt-1 break-words text-xl font-bold tabular-nums text-emerald-600">{completedByCurrency}</p>
          <p className="mt-1 text-xs text-muted-foreground">Reversements marchands honorés, ventilés par devise</p>
        </div>
        <div className="rounded-2xl border bg-card p-5">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Total des demandes</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-foreground">{(payouts.data ?? []).length}</p>
          <p className="mt-1 text-xs text-muted-foreground">Toutes entreprises confondues</p>
        </div>
      </div>

      {/* Barre d'outils et filtres */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4">
        <div className="flex gap-2">
          {(["pending", "processing", "completed", "rejected", "all"] as const).map((s) => (
            <Button
              key={s}
              size="sm"
              variant={filter === s ? "default" : "outline"}
              onClick={() => setFilter(s)}
              className="text-xs"
            >
              {{ pending: "En attente", processing: "En cours", completed: "Virés", rejected: "Rejetés", all: "Tous" }[s]}
            </Button>
          ))}
        </div>
        <Button size="sm" variant="outline" onClick={exportPayoutsCsv} className="text-xs">
          <Download className="mr-1.5 h-3.5 w-3.5" />
          Exporter CSV
        </Button>
      </div>

      {/* Liste des demandes de reversements */}
      <div className="divide-y rounded-2xl border bg-card overflow-hidden">
        {list.map((p: any) => (
          <div key={p.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-lg text-foreground tabular-nums">
                  {Number(p.amount).toLocaleString("fr-FR")} {p.currency}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                    p.status === "completed"
                      ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20"
                      : p.status === "rejected"
                      ? "bg-red-500/10 text-red-600 border-red-500/20"
                      : "bg-amber-500/10 text-amber-600 border-amber-500/20"
                  }`}
                >
                  {statusText(p.status, "fr")}
                </span>
                <span className="text-xs font-semibold text-site">
                  {p.tenants?.name ?? "Entreprise inconnue"}
                </span>
              </div>

              <p className="mt-1 text-xs text-muted-foreground">
                {p.method === "mobile_money" ? (
                  <>
                    📱 Mobile Money ({p.recipient_operator ?? "Opérateur"}) :{" "}
                    <span className="font-mono text-foreground font-semibold">{p.recipient_phone}</span> — {p.recipient_name}
                  </>
                ) : (
                  <>
                    🏦 Virement ({p.bank_name ?? "Banque"}) :{" "}
                    <span className="font-mono text-foreground font-semibold">{p.bank_iban}</span> — {p.recipient_name}
                  </>
                )}
              </p>

              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Demandé le {new Date(p.created_at).toLocaleString("fr-FR")}
                {p.reference && ` · Réf virement : ${p.reference}`}
                {p.processed_at && ` · Traité le ${new Date(p.processed_at).toLocaleString("fr-FR")}`}
              </p>

              {p.rejection_reason && (
                <p className="mt-1 text-xs text-red-600 font-medium">Motif du rejet : {p.rejection_reason}</p>
              )}

              {/* Formulaire de validation directe */}
              {processingId === p.id && (
                <div className="mt-3 p-3 rounded-xl bg-muted/50 border space-y-2 animate-in fade-in">
                  <p className="text-xs font-semibold text-foreground">Saisir la référence du virement (ex. ID transaction MTN/Moov/Banque) :</p>
                  <div className="flex gap-2">
                    <Input
                      placeholder="Ex. FDP-TRX-987654 ou REF123456"
                      value={refInput}
                      onChange={(e) => setRefInput(e.target.value)}
                      className="text-xs h-9"
                    />
                    <Button size="sm" onClick={() => completePayout(p)} disabled={saving} className="text-xs">
                      {saving ? "Validation..." : "Confirmer le virement"}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => { setProcessingId(null); setRefInput(""); }} className="text-xs">
                      Annuler
                    </Button>
                  </div>
                </div>
              )}

              {/* Formulaire de rejet direct */}
              {rejectingId === p.id && (
                <div className="mt-3 p-3 rounded-xl bg-red-500/10 border border-red-500/20 space-y-2 animate-in fade-in">
                  <p className="text-xs font-semibold text-red-700">Motif du refus (visible par l'entreprise) :</p>
                  <div className="flex gap-2">
                    <Input
                      placeholder="Ex. Numéro Mobile Money erroné, nom ne correspond pas..."
                      value={reasonInput}
                      onChange={(e) => setReasonInput(e.target.value)}
                      className="text-xs h-9 bg-background"
                    />
                    <Button size="sm" variant="destructive" onClick={() => rejectPayout(p)} disabled={saving} className="text-xs">
                      {saving ? "Rejet..." : "Confirmer le rejet"}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => { setRejectingId(null); setReasonInput(""); }} className="text-xs">
                      Annuler
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {["pending", "approved", "processing"].includes(p.status) && !processingId && !rejectingId && (
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  onClick={() => { setProcessingId(p.id); setRejectingId(null); setRefInput(""); }}
                  className="rounded-xl text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                  Valider le virement
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => { setRejectingId(p.id); setProcessingId(null); setReasonInput(""); }}
                  className="rounded-xl text-xs text-red-600 border-red-200 hover:bg-red-50"
                >
                  Rejeter
                </Button>
              </div>
            )}
          </div>
        ))}

        {list.length === 0 && (
          <div className="p-10 text-center text-sm text-muted-foreground">
            {payouts.isError ? <><p className="font-medium text-destructive">Impossible de charger les demandes de reversement.</p><Button className="mt-3" size="sm" variant="outline" onClick={() => void payouts.refetch()}>Réessayer</Button></> : payouts.isLoading ? "Chargement des demandes…" : "Aucune demande de retrait dans cette vue."}
          </div>
        )}
      </div>
    </div>
  );
}

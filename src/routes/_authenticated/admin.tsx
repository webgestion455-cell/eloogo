import { RegionalPrices, TemplateEditor } from "@/components/admin/AdminExtras";
import { MfaGate } from "@/components/security/MfaGate";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Building2, Users, Crown, ShieldX, ExternalLink, Trash2, LayoutDashboard, CreditCard, Tags, LayoutTemplate, Inbox, Flag, Wrench,
  ScrollText, Menu, X, Ban, CheckCircle2, Gift, Search, Download, ShieldCheck, Receipt, Globe2, AlertTriangle, MoreHorizontal, LogOut,
} from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { setUserBan } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Logo } from "@/components/Logo";
import { Switch } from "@/components/ui/switch";
import { PaymentLogo } from "@/components/payments/PaymentLogos";
import { ThemeToggle } from "@/lib/theme";
import { SECTORS } from "@/modules/registry";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({ meta: [{ title: "Super Admin — ElooGo" }, { name: "description", content: "Administration de la plateforme ElooGo." }, { property: "og:title", content: "Super Admin — ElooGo" }, { property: "og:description", content: "Administration plateforme." }, { name: "robots", content: "noindex" }] }),
  component: () => <MfaGate><Admin /></MfaGate>,
});

type TenantRow = { id: string; name: string; slug: string; sector: string; plan_code: string; country: string | null; created_at: string; members: number; orders: number; status: string; suspended_reason: string | null; email: string | null; phone: string | null; sub_status: string | null; current_period_end: string | null; billing_cycle: string | null };
type Overview = { tenants: number; suspended: number; users: number; members: number; orders: number; records: number; domains: number; paid: number; trialing: number; past_due: number; open_messages: number;
  revenue: Record<string, number>; signups: { d: string; n: number }[]; by_plan: Record<string, number>; by_sector: Record<string, number>; by_country: Record<string, number>; list: TenantRow[] };
type UserRow = { id: string; email: string; created_at: string; last_sign_in_at: string | null; email_confirmed_at: string | null; banned_until: string | null; full_name: string | null; is_admin: boolean; tenants: number };
type Flag = { id: string; key: string; scope: string; scope_value: string | null; enabled: boolean };

const SECTIONS = [
  { id: "overview", label: "Vue d'ensemble", icon: LayoutDashboard, group: "Pilotage" },
  { id: "tenants", label: "Entreprises", icon: Building2, group: "Pilotage" },
  { id: "users", label: "Utilisateurs", icon: Users, group: "Pilotage" },
  { id: "billing", label: "Abonnements & revenus", icon: CreditCard, group: "Business" },
  { id: "plans", label: "Tarifs par région", icon: Tags, group: "Business" },
  { id: "templates", label: "Modèles de site", icon: LayoutTemplate, group: "Produit" },
  { id: "flags", label: "Feature flags", icon: Flag, group: "Produit" },
  { id: "messages", label: "Messages", icon: Inbox, group: "Support" },
  { id: "logs", label: "Journal plateforme", icon: ScrollText, group: "Support" },
  { id: "payments", label: "Moyens de paiement", icon: CreditCard, group: "Business" },
  { id: "maintenance", label: "Maintenance", icon: Wrench, group: "Support" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

const sectorName = (s: string) => SECTORS.find((x) => x.id === s)?.name ?? s;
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
  const [tab, setTab] = useState<SectionId>("overview");
  const [drawer, setDrawer] = useState(false);
  const isAdmin = useQuery({ queryKey: ["is-admin"], queryFn: async () => Boolean((await db.rpc("claim_platform_admin")).data) });
  const ov = useQuery({ enabled: isAdmin.data === true, queryKey: ["admin-overview"], queryFn: async () => { const { data, error } = await db.rpc("admin_overview"); if (error) throw error; return data as Overview; } });
  const ps = useQuery({ enabled: isAdmin.data === true, queryKey: ["platform"], queryFn: async () => (await db.from("platform_settings").select("*").eq("id", 1).single()).data as { maintenance: boolean; maintenance_message: string | null } });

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
  const badge = (id: SectionId) => id === "messages" ? ov.data?.open_messages : id === "maintenance" && ps.data?.maintenance ? "ON" : id === "tenants" ? ov.data?.suspended || undefined : undefined;

  const nav = (
    <nav className="flex h-full flex-col p-4">
      <div className="mb-6 flex items-center justify-between"><Logo inverted /><button className="text-sidebar-foreground md:hidden" onClick={() => setDrawer(false)} aria-label="Fermer"><X className="h-5 w-5" /></button></div>
      <div className="mb-4 rounded-lg bg-sidebar-accent p-3"><p className="text-sm font-semibold text-sidebar-accent-foreground">Super Admin</p><p className="text-xs text-sidebar-foreground/60">Contrôle total de la plateforme</p></div>
      <div className="flex-1 space-y-0.5 overflow-y-auto">
        {SECTIONS.map((s, i) => (
          <div key={s.id}>
            {SECTIONS[i - 1]?.group !== s.group && <p className="px-3 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-widest text-sidebar-foreground/40">{s.group}</p>}
            <button onClick={() => { setTab(s.id); setDrawer(false); }} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition ${tab === s.id ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground" : "text-sidebar-foreground/80 hover:bg-sidebar-accent"}`}>
              <s.icon className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1 truncate">{s.label}</span>
              {badge(s.id) ? <span className="rounded-full bg-pink px-1.5 text-[10px] font-semibold text-pink-foreground">{badge(s.id)}</span> : null}
            </button>
          </div>
        ))}
      </div>
      <div className="space-y-1 border-t border-sidebar-border pt-3">
        <Link to="/app" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent"><Building2 className="h-4 w-4" />Mes espaces</Link>
        <Link to="/compte" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent"><ShieldCheck className="h-4 w-4" />Mon compte</Link>
        <ThemeToggle className="border-sidebar-border bg-transparent" />
        <button onClick={async () => { await supabase.auth.signOut(); window.location.href = "/auth"; }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent"><LogOut className="h-4 w-4" />Déconnexion</button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen bg-muted/30 md:flex">
      <aside className="hidden w-64 shrink-0 bg-sidebar md:sticky md:top-0 md:block md:h-screen">{nav}</aside>
      {drawer && <div className="fixed inset-0 z-50 md:hidden"><button className="absolute inset-0 bg-foreground/40" onClick={() => setDrawer(false)} aria-label="Fermer" /><aside className="absolute left-0 top-0 h-full w-72 max-w-[85vw] bg-sidebar animate-in slide-in-from-left">{nav}</aside></div>}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b bg-background/90 px-4 py-3 backdrop-blur md:px-8">
          <button className="md:hidden" onClick={() => setDrawer(true)} aria-label="Menu"><Menu className="h-5 w-5" /></button>
          <div className="min-w-0 flex-1"><p className="text-xs text-muted-foreground">{current.group}</p><h1 className="truncate text-lg font-semibold md:text-xl">{current.label}</h1></div>
          {ps.data?.maintenance && <span className="hidden rounded-full bg-warning/20 px-3 py-1 text-xs font-semibold sm:inline">Maintenance active</span>}
        </header>
        <main key={tab} className="app-main animate-rise mx-auto max-w-7xl p-3 pb-28 sm:p-4 md:p-8">
          {tab === "overview" && <OverviewView o={ov.data} go={setTab} />}
          {tab === "tenants" && <TenantsView list={ov.data?.list ?? []} loading={ov.isLoading} refresh={refresh} />}
          {tab === "users" && <UsersView />}
          {tab === "billing" && <BillingView o={ov.data} />}
          {tab === "plans" && <RegionalPrices />}
          {tab === "templates" && <TemplateEditor />}
          {tab === "flags" && <FlagsView />}
          {tab === "messages" && <MessagesView onChange={refresh} />}
          {tab === "logs" && <LogsView />}
          {tab === "maintenance" && <MaintenanceView ps={ps.data} />}
          {tab === "payments" && <PaymentMethodsView pm={(ps.data as { payment_methods?: Record<string, boolean> } | undefined)?.payment_methods} />}
        </main>
        <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Navigation Super Admin">
          {SECTIONS.slice(0, 4).map((s) => <button key={s.id} onClick={() => setTab(s.id)} className={`flex flex-col items-center gap-1 py-2.5 text-[10px] ${tab === s.id ? "font-semibold text-foreground" : "text-muted-foreground"}`}><s.icon className="h-5 w-5" /><span className="max-w-full truncate px-1">{s.label.split(" ")[0]}</span></button>)}
          <button onClick={() => setDrawer(true)} className="flex flex-col items-center gap-1 py-2.5 text-[10px] text-muted-foreground"><MoreHorizontal className="h-5 w-5" />Plus</button>
        </nav>
      </div>
    </div>
  );
}

function Kpi({ icon: Icon, label, value, hint }: { icon: typeof Users; label: string; value: React.ReactNode; hint?: string }) {
  return <div className="min-w-0 rounded-2xl border bg-background p-4 shadow-soft sm:p-5"><div className="flex items-center justify-between"><p className="truncate text-xs text-muted-foreground">{label}</p><Icon className="h-4 w-4 shrink-0 text-pink" /></div><p className="mt-2 truncate text-2xl font-semibold tracking-tight">{value ?? "—"}</p>{hint && <p className="mt-1 truncate text-xs text-muted-foreground">{hint}</p>}</div>;
}

function Bars({ data }: { data: Record<string, number> }) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map((e) => e[1]));
  if (!entries.length) return <p className="text-sm text-muted-foreground">Aucune donnée.</p>;
  return <ul className="space-y-2.5">{entries.map(([k, v]) => <li key={k} className="text-sm"><div className="flex justify-between gap-2"><span className="truncate">{k}</span><span className="font-semibold">{v}</span></div><div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-pink transition-all duration-700" style={{ width: `${(v / max) * 100}%` }} /></div></li>)}</ul>;
}

function OverviewView({ o, go }: { o?: Overview; go: (s: SectionId) => void }) {
  const max = Math.max(1, ...(o?.signups ?? []).map((s) => s.n));
  const rev = Object.entries(o?.revenue ?? {}).map(([c, v]) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: c, maximumFractionDigits: 0 }).format(v)).join(" · ") || "0";
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon={Building2} label="Entreprises" value={o?.tenants} hint={`${o?.suspended ?? 0} suspendue(s)`} />
        <Kpi icon={Users} label="Utilisateurs" value={o?.users} hint={`${o?.members ?? 0} rattachements`} />
        <Kpi icon={Crown} label="Abonnés payants" value={o?.paid} hint={`${o?.trialing ?? 0} en essai · ${o?.past_due ?? 0} impayé(s)`} />
        <Kpi icon={Receipt} label="Revenus encaissés" value={rev} hint="Toutes factures payées" />
        <Kpi icon={Receipt} label="Commandes" value={o?.orders} />
        <Kpi icon={ScrollText} label="Fiches métier" value={o?.records} />
        <Kpi icon={Globe2} label="Domaines" value={o?.domains} />
        <Kpi icon={Inbox} label="Messages à traiter" value={o?.open_messages} />
      </div>
      {(o?.past_due ?? 0) > 0 && <button onClick={() => go("billing")} className="flex w-full items-center gap-3 rounded-2xl border border-warning/50 bg-warning/10 p-4 text-left text-sm"><AlertTriangle className="h-5 w-5 shrink-0" />{o?.past_due} entreprise(s) en période de grâce pour paiement échoué. Voir les abonnements.</button>}
      <div className="rounded-2xl border bg-background p-5 shadow-soft">
        <div className="flex items-center justify-between"><p className="font-semibold">Nouvelles entreprises · 30 jours</p><p className="text-sm text-muted-foreground">{(o?.signups ?? []).reduce((a, b) => a + b.n, 0)} au total</p></div>
        <div className="mt-6 flex h-40 items-end gap-[3px]">
          {(o?.signups ?? []).map((s) => <div key={s.d} className="group relative flex-1"><div className="w-full rounded-t bg-pink/80 transition-all duration-700 group-hover:bg-pink" style={{ height: `${Math.max(3, (s.n / max) * 150)}px` }} /><span className="pointer-events-none absolute -top-7 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-foreground px-1.5 py-0.5 text-[10px] text-background group-hover:block">{s.d.slice(5)} · {s.n}</span></div>)}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border bg-background p-5 shadow-soft"><p className="mb-4 font-semibold">Par plan</p><Bars data={o?.by_plan ?? {}} /></div>
        <div className="rounded-2xl border bg-background p-5 shadow-soft"><p className="mb-4 font-semibold">Par secteur</p><Bars data={Object.fromEntries(Object.entries(o?.by_sector ?? {}).map(([k, v]) => [sectorName(k), v]))} /></div>
        <div className="rounded-2xl border bg-background p-5 shadow-soft"><p className="mb-4 font-semibold">Par pays</p><Bars data={o?.by_country ?? {}} /></div>
      </div>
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
  async function toggleAdmin(u: UserRow) { const { error } = await db.rpc("admin_set_admin", { p_user: u.id, p_on: !u.is_admin }); if (error) toast.error(friendlyError(error)); else { toast.success("Rôle mis à jour"); qc.invalidateQueries({ queryKey: ["admin-users"] }); } }
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Rechercher" placeholder="Email ou nom…" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} /></div><Button variant="outline" onClick={() => csv("utilisateurs.csv", rows)}><Download className="mr-2 h-4 w-4" />CSV</Button></div>
      <ul className="divide-y rounded-2xl border bg-background">
        {rows.map((u) => (
          <li key={u.id} className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div className="min-w-0"><p className="flex flex-wrap items-center gap-2 font-medium"><span className="truncate">{u.email}</span>{u.is_admin && <span className="rounded-full bg-pink/15 px-2 text-[11px] font-semibold text-pink">Admin</span>}{banned(u) && <span className="rounded-full bg-destructive/15 px-2 text-[11px] font-semibold text-destructive">Suspendu</span>}{!u.email_confirmed_at && <span className="rounded-full bg-muted px-2 text-[11px]">Non vérifié</span>}</p>
              <p className="text-xs text-muted-foreground">{u.full_name ?? "—"} · {u.tenants} espace(s) · inscrit le {fmtDate(u.created_at)} · dernière connexion {fmtDate(u.last_sign_in_at)}</p></div>
            <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => toggleAdmin(u)}>{u.is_admin ? "Retirer admin" : "Nommer admin"}</Button><Button size="sm" variant={banned(u) ? "default" : "outline"} className={banned(u) ? "" : "text-destructive"} onClick={() => toggleBan(u)}>{banned(u) ? "Réactiver" : "Suspendre"}</Button></div>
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
      <div className="rounded-2xl border bg-background"><div className="flex items-center justify-between border-b p-4"><p className="font-semibold">Factures</p><Button size="sm" variant="outline" onClick={() => csv("factures.csv", (inv.data ?? []).map((i) => ({ date: i.created_at, entreprise: i.tenants?.name, montant: i.amount, devise: i.currency, statut: i.status })))}><Download className="mr-2 h-4 w-4" />CSV</Button></div>
        <ul className="divide-y">{inv.data?.map((i) => <li key={i.id} className="flex flex-wrap justify-between gap-2 p-4 text-sm"><span className="min-w-0 truncate">{i.tenants?.name ?? "—"} · {fmtDate(i.created_at)}</span><span className="font-semibold">{i.amount} {i.currency} · {i.status}</span></li>)}{inv.data?.length === 0 && <li className="p-8 text-center text-muted-foreground">Aucune facture.</li>}</ul></div>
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

function MessagesView({ onChange }: { onChange: () => void }) {
  const qc = useQueryClient(); const [only, setOnly] = useState(true);
  const msgs = useQuery({ queryKey: ["contact-msgs"], queryFn: async () => (await db.from("contact_messages").select("*").order("created_at", { ascending: false }).limit(300)).data as { id: string; name: string; email: string; company: string | null; phone: string | null; topic: string | null; message: string; handled: boolean; created_at: string }[] });
  const list = (msgs.data ?? []).filter((m) => !only || !m.handled);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm"><Switch checked={only} onCheckedChange={setOnly} id="only" /><label htmlFor="only">Seulement les messages à traiter</label></div>
      <ul className="divide-y rounded-2xl border bg-background">{list.map((m) => (
        <li key={m.id} className="p-5 text-sm"><div className="flex flex-wrap justify-between gap-2"><p className="min-w-0 font-medium">{m.name} · <a className="break-all underline" href={`mailto:${m.email}`}>{m.email}</a>{m.company ? ` · ${m.company}` : ""}{m.phone ? ` · ${m.phone}` : ""}</p><span className="text-xs text-muted-foreground">{new Date(m.created_at).toLocaleString("fr-FR")} · {m.topic}</span></div>
          <p className="mt-2 whitespace-pre-wrap break-words text-muted-foreground">{m.message}</p>
          <div className="mt-3 flex gap-2"><Button size="sm" asChild variant="outline"><a href={`mailto:${m.email}?subject=${encodeURIComponent("Re: votre message à ElooGo")}`}>Répondre</a></Button><Button size="sm" variant={m.handled ? "outline" : "default"} onClick={async () => { await db.from("contact_messages").update({ handled: !m.handled }).eq("id", m.id); qc.invalidateQueries({ queryKey: ["contact-msgs"] }); onChange(); }}>{m.handled ? "Rouvrir" : "Marquer comme traité"}</Button></div></li>))}
        {!list.length && <li className="p-10 text-center text-muted-foreground">Aucun message.</li>}</ul>
    </div>
  );
}

function LogsView() {
  const logs = useQuery({ queryKey: ["platform-logs"], queryFn: async () => (await db.from("platform_audit_logs").select("*").order("created_at", { ascending: false }).limit(300)).data as { id: number; action: string; details: Record<string, unknown>; created_at: string }[] });
  return (
    <ul className="divide-y rounded-2xl border bg-background">{logs.data?.map((l) => <li key={l.id} className="grid gap-1 p-4 text-sm sm:grid-cols-[180px_minmax(0,1fr)]"><span className="text-xs text-muted-foreground">{new Date(l.created_at).toLocaleString("fr-FR")}</span><div className="min-w-0"><p className="font-mono font-medium">{l.action}</p><p className="truncate text-xs text-muted-foreground">{JSON.stringify(l.details)}</p></div></li>)}
      {logs.data?.length === 0 && <li className="p-10 text-center text-muted-foreground">Aucune action enregistrée.</li>}</ul>
  );
}

const PM = [
  { id: "card", label: "Carte bancaire", desc: "Visa, Mastercard via Stripe" },
  { id: "paypal", label: "PayPal", desc: "Compte PayPal ou carte via PayPal" },
  { id: "mobile_money", label: "Mobile Money", desc: "MTN, Moov, Orange, Wave via FedaPay" },
];
function PaymentMethodsView({ pm }: { pm?: Record<string, boolean> }) {
  const qc = useQueryClient();
  const cur = { card: pm?.["card"] !== false, paypal: pm?.["paypal"] !== false, mobile_money: pm?.["mobile_money"] !== false };
  async function toggle(id: string, on: boolean) {
    const { error } = await db.from("platform_settings").update({ payment_methods: { ...cur, [id]: on }, updated_at: new Date().toISOString() }).eq("id", 1);
    if (error) toast.error(friendlyError(error)); else { toast.success(on ? "Moyen de paiement visible" : "Moyen de paiement masqué"); qc.invalidateQueries({ queryKey: ["platform"] }); }
  }
  return (
    <div className="space-y-3 rounded-2xl border bg-background p-6">
      <div><p className="font-semibold">Moyens de paiement des abonnements et domaines</p><p className="text-sm text-muted-foreground">Masquez un moyen de paiement pour toute la plateforme. Il disparaît des pages Abonnement et Domaines, et le serveur le refuse.</p></div>
      {PM.map((m) => (
        <div key={m.id} className="flex items-center gap-4 rounded-xl border p-4">
          <PaymentLogo method={m.id} className="h-10 w-14 shrink-0" />
          <div className="min-w-0 flex-1"><p className="font-medium">{m.label}</p><p className="text-xs text-muted-foreground">{m.desc}</p></div>
          <span className={`hidden text-xs sm:inline ${cur[m.id as keyof typeof cur] ? "text-success" : "text-muted-foreground"}`}>{cur[m.id as keyof typeof cur] ? "Visible" : "Masqué"}</span>
          <Switch aria-label={`Afficher ${m.label}`} checked={cur[m.id as keyof typeof cur]} onCheckedChange={(v) => toggle(m.id, v)} />
        </div>
      ))}
    </div>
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

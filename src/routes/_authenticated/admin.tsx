import { MfaGate } from "@/components/security/MfaGate";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Building2, Users, Receipt, Crown, ShieldX, ExternalLink, Trash2 } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Logo } from "@/components/Logo";
import { Switch } from "@/components/ui/switch";
import { ThemeToggle } from "@/lib/theme";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({ meta: [{ title: "Super Admin — ElooGo" }, { name: "description", content: "Administration de la plateforme ElooGo." }, { property: "og:title", content: "Super Admin — ElooGo" }, { property: "og:description", content: "Administration plateforme." }, { name: "robots", content: "noindex" }] }),
  component: () => <MfaGate><Admin /></MfaGate>,
});

type Overview = { tenants: number; users: number; members: number; orders: number; paid: number; by_plan: Record<string, number>; by_sector: Record<string, number>;
  list: { id: string; name: string; slug: string; sector: string; plan_code: string; country: string | null; created_at: string; members: number; orders: number }[] };
type Flag = { id: string; key: string; scope: string; scope_value: string | null; enabled: boolean };

function Admin() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"tenants" | "flags" | "maintenance" | "messages" | "plans">("tenants");
  const [q, setQ] = useState("");
  const isAdmin = useQuery({ queryKey: ["is-admin"], queryFn: async () => Boolean((await db.rpc("claim_platform_admin")).data) });
  const ov = useQuery({ enabled: isAdmin.data === true, queryKey: ["admin-overview"], queryFn: async () => {
    const { data, error } = await db.rpc("admin_overview"); if (error) throw error; return data as Overview;
  } });
  const flags = useQuery({ enabled: isAdmin.data === true, queryKey: ["flags"], queryFn: async () => {
    const { data, error } = await db.from("feature_flags").select("*").order("key"); if (error) throw error; return data as Flag[];
  } });
  const ps = useQuery({ enabled: isAdmin.data === true, queryKey: ["platform"], queryFn: async () => (await db.from("platform_settings").select("*").eq("id", 1).single()).data as { maintenance: boolean; maintenance_message: string | null } });
  const msgs = useQuery({ enabled: isAdmin.data === true && tab === "messages", queryKey: ["contact-msgs"], queryFn: async () => (await db.from("contact_messages").select("*").order("created_at", { ascending: false }).limit(200)).data as { id: string; name: string; email: string; company: string | null; phone: string | null; topic: string | null; message: string; handled: boolean; created_at: string }[] });
  const plans = useQuery({ enabled: isAdmin.data === true && tab === "plans", queryKey: ["admin-plans"], queryFn: async () => (await db.from("plans").select("*").order("sort")).data as { code: string; name: string; price_monthly: number; price_yearly: number }[] });
  const [mmsg, setMmsg] = useState<string | null>(null);
  const [nf, setNf] = useState({ key: "", scope: "global", scope_value: "" });

  if (isAdmin.isLoading) return <p className="p-10 text-muted-foreground">Vérification des droits…</p>;
  if (!isAdmin.data) return (
    <div className="grid min-h-screen place-items-center p-6 text-center">
      <div><ShieldX className="mx-auto h-10 w-10" /><h1 className="mt-4 text-2xl font-semibold">Accès réservé</h1>
        <p className="mt-2 text-muted-foreground">Cet espace est réservé au Super Admin de la plateforme (email vérifié requis).</p>
        <Button asChild className="mt-6"><Link to="/app">Retour à mes espaces</Link></Button></div>
    </div>
  );

  async function setPlan(id: string, plan: string) {
    const { error } = await db.from("tenants").update({ plan_code: plan }).eq("id", id);
    if (error) toast.error(friendlyError(error)); else { toast.success("Plan mis à jour"); qc.invalidateQueries({ queryKey: ["admin-overview"] }); }
  }
  async function addFlag() {
    if (!nf.key.trim()) return;
    const { error } = await db.from("feature_flags").insert({ key: nf.key.trim(), scope: nf.scope, scope_value: nf.scope === "global" ? null : nf.scope_value || null });
    if (error) toast.error(friendlyError(error)); else { setNf({ key: "", scope: "global", scope_value: "" }); qc.invalidateQueries({ queryKey: ["flags"] }); }
  }
  async function toggleFlag(f: Flag) { await db.from("feature_flags").update({ enabled: !f.enabled }).eq("id", f.id); qc.invalidateQueries({ queryKey: ["flags"] }); }
  async function delFlag(f: Flag) { await db.from("feature_flags").delete().eq("id", f.id); qc.invalidateQueries({ queryKey: ["flags"] }); }

  async function setMaintenance(on: boolean) {
    const { error } = await db.from("platform_settings").update({ maintenance: on, maintenance_message: mmsg ?? ps.data?.maintenance_message ?? null, updated_at: new Date().toISOString() }).eq("id", 1);
    if (error) toast.error(friendlyError(error)); else { toast.success(on ? "Maintenance activée" : "Maintenance désactivée"); qc.invalidateQueries({ queryKey: ["platform"] }); }
  }
  async function savePlan(code: string, k: "price_monthly" | "price_yearly", v: number) {
    const { error } = await db.from("plans").update({ [k]: v }).eq("code", code);
    if (error) toast.error(friendlyError(error)); else toast.success("Tarif mis à jour");
  }
  const o = ov.data;
  const list = (o?.list ?? []).filter((t) => (t.name + t.slug).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="min-h-screen bg-muted/30">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <div className="flex items-center gap-3"><Logo /><span className="rounded-full bg-primary px-2.5 py-0.5 text-xs text-primary-foreground">Super Admin</span></div>
          <div className="flex items-center gap-2"><ThemeToggle /><Button asChild variant="ghost" size="sm"><Link to="/app">Mes espaces</Link></Button></div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-8">
        <h1 className="text-3xl font-semibold">Plateforme</h1>
        <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          {[[Building2, "Entreprises", o?.tenants], [Users, "Utilisateurs", o?.users], [Crown, "Plans payants", o?.paid], [Receipt, "Commandes", o?.orders]].map(([I, k, v]) => {
            const Icon = I as typeof Users;
            return <div key={k as string} className="rounded-2xl border bg-background p-5"><Icon className="h-4 w-4 text-muted-foreground" /><p className="mt-3 text-xs text-muted-foreground">{k as string}</p><p className="text-2xl font-semibold">{(v as number | undefined) ?? "—"}</p></div>;
          })}
        </div>
        <div className="mt-8 flex gap-2 overflow-x-auto">
          {([["tenants", "Entreprises"], ["plans", "Tarifs"], ["messages", "Messages"], ["flags", "Feature flags"], ["maintenance", "Maintenance"]] as const).map(([t, l]) => <Button key={t} size="sm" variant={tab === t ? "default" : "outline"} className="shrink-0 rounded-full" onClick={() => setTab(t)}>{l}{t === "maintenance" && ps.data?.maintenance ? " · active" : ""}</Button>)}
        </div>
        {tab === "tenants" ? (
          <div className="mt-4 overflow-hidden rounded-2xl border bg-background">
            <div className="border-b p-3"><Input placeholder="Rechercher une entreprise…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" /></div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground"><tr>{["Entreprise", "Secteur", "Pays", "Membres", "Commandes", "Plan", ""].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
                <tbody>
                  {list.map((t) => (
                    <tr key={t.id} className="border-t">
                      <td className="px-4 py-3"><p className="font-medium">{t.name}</p><p className="text-xs text-muted-foreground">/s/{t.slug}</p></td>
                      <td className="px-4 py-3">{t.sector}</td><td className="px-4 py-3">{t.country ?? "—"}</td>
                      <td className="px-4 py-3">{t.members}</td><td className="px-4 py-3">{t.orders}</td>
                      <td className="px-4 py-3"><select className="rounded-md border bg-background px-2 py-1" value={t.plan_code} onChange={(e) => setPlan(t.id, e.target.value)}>{["essentiel", "pro", "business"].map((p) => <option key={p}>{p}</option>)}</select></td>
                      <td className="px-4 py-3"><a href={`/s/${t.slug}`} target="_blank" rel="noreferrer" aria-label="Voir le site"><ExternalLink className="h-4 w-4" /></a></td>
                    </tr>
                  ))}
                  {list.length === 0 && <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">{ov.isLoading ? "Chargement…" : "Aucune entreprise."}</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        ) : tab === "maintenance" ? (
          <div className="mt-4 space-y-4 rounded-2xl border bg-background p-6">
            <div className="flex items-center justify-between gap-4"><div><p className="font-semibold">Mode maintenance</p><p className="text-sm text-muted-foreground">Bloque l'accès au site ElooGo, aux dashboards et aux sites des entreprises. Les Super Admins et la page de connexion restent accessibles.</p></div>
              <Switch checked={Boolean(ps.data?.maintenance)} onCheckedChange={setMaintenance} /></div>
            <div className="space-y-1.5"><label className="text-sm font-medium" htmlFor="mm">Message affiché aux visiteurs</label><Input id="mm" placeholder="Ex. Mise à jour en cours, retour prévu à 14 h." value={mmsg ?? ps.data?.maintenance_message ?? ""} onChange={(e) => setMmsg(e.target.value)} /></div>
            <Button variant="outline" onClick={() => setMaintenance(Boolean(ps.data?.maintenance))}>Enregistrer le message</Button>
          </div>
        ) : tab === "messages" ? (
          <ul className="mt-4 divide-y rounded-2xl border bg-background">
            {msgs.data?.map((m) => (
              <li key={m.id} className="p-5 text-sm"><div className="flex flex-wrap justify-between gap-2"><p className="font-medium">{m.name} · <a className="underline" href={`mailto:${m.email}`}>{m.email}</a>{m.company ? ` · ${m.company}` : ""}{m.phone ? ` · ${m.phone}` : ""}</p><span className="text-xs text-muted-foreground">{new Date(m.created_at).toLocaleString("fr-FR")} · {m.topic}</span></div>
                <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{m.message}</p>
                <Button size="sm" variant={m.handled ? "outline" : "default"} className="mt-3" onClick={async () => { await db.from("contact_messages").update({ handled: !m.handled }).eq("id", m.id); qc.invalidateQueries({ queryKey: ["contact-msgs"] }); }}>{m.handled ? "Traité" : "Marquer comme traité"}</Button></li>
            ))}
            {msgs.data?.length === 0 && <li className="p-10 text-center text-muted-foreground">Aucun message.</li>}
          </ul>
        ) : tab === "plans" ? (
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {plans.data?.map((p) => (
              <div key={p.code} className="space-y-3 rounded-2xl border bg-background p-5"><p className="font-semibold">{p.name}</p>
                <label className="block text-sm">Prix mensuel (€)<Input type="number" min={0} defaultValue={p.price_monthly} onBlur={(e) => savePlan(p.code, "price_monthly", Number(e.target.value))} /></label>
                <label className="block text-sm">Prix annuel (€)<Input type="number" min={0} defaultValue={p.price_yearly} onBlur={(e) => savePlan(p.code, "price_yearly", Number(e.target.value))} /></label>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-4 rounded-2xl border bg-background p-5">
            <div className="grid gap-2 sm:grid-cols-[1fr_140px_1fr_auto]">
              <Input placeholder="Clé (ex. delivery.live_tracking)" value={nf.key} onChange={(e) => setNf({ ...nf, key: e.target.value })} />
              <select className="h-10 rounded-md border bg-background px-2 text-sm" value={nf.scope} onChange={(e) => setNf({ ...nf, scope: e.target.value })}>
                <option value="global">Global</option><option value="plan">Plan</option><option value="sector">Secteur</option><option value="tenant">Entreprise</option>
              </select>
              <Input disabled={nf.scope === "global"} placeholder="Valeur (pro, restaurant, slug…)" value={nf.scope_value} onChange={(e) => setNf({ ...nf, scope_value: e.target.value })} />
              <Button onClick={addFlag}>Ajouter</Button>
            </div>
            <ul className="mt-5 divide-y">
              {flags.data?.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div><p className="font-mono">{f.key}</p><p className="text-xs text-muted-foreground">{f.scope}{f.scope_value ? ` · ${f.scope_value}` : ""}</p></div>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant={f.enabled ? "default" : "outline"} onClick={() => toggleFlag(f)}>{f.enabled ? "Activé" : "Désactivé"}</Button>
                    <Button size="icon" variant="ghost" aria-label="Supprimer" onClick={() => delFlag(f)}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </li>
              ))}
              {flags.data?.length === 0 && <li className="py-6 text-center text-muted-foreground">Aucun flag.</li>}
            </ul>
          </div>
        )}
      </main>
    </div>
  );
}

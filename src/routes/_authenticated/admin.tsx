import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Building2, Users, Receipt, Crown, ShieldX, ExternalLink, Trash2 } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Logo } from "@/components/Logo";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({ meta: [{ title: "Super Admin — Vitrelo" }, { name: "description", content: "Administration de la plateforme Vitrelo." }, { property: "og:title", content: "Super Admin — Vitrelo" }, { property: "og:description", content: "Administration plateforme." }, { name: "robots", content: "noindex" }] }),
  component: Admin,
});

type Overview = { tenants: number; users: number; members: number; orders: number; paid: number; by_plan: Record<string, number>; by_sector: Record<string, number>;
  list: { id: string; name: string; slug: string; sector: string; plan_code: string; country: string | null; created_at: string; members: number; orders: number }[] };
type Flag = { id: string; key: string; scope: string; scope_value: string | null; enabled: boolean };

function Admin() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"tenants" | "flags">("tenants");
  const [q, setQ] = useState("");
  const isAdmin = useQuery({ queryKey: ["is-admin"], queryFn: async () => Boolean((await db.rpc("claim_platform_admin")).data) });
  const ov = useQuery({ enabled: isAdmin.data === true, queryKey: ["admin-overview"], queryFn: async () => {
    const { data, error } = await db.rpc("admin_overview"); if (error) throw error; return data as Overview;
  } });
  const flags = useQuery({ enabled: isAdmin.data === true, queryKey: ["flags"], queryFn: async () => {
    const { data, error } = await db.from("feature_flags").select("*").order("key"); if (error) throw error; return data as Flag[];
  } });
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

  const o = ov.data;
  const list = (o?.list ?? []).filter((t) => (t.name + t.slug).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="min-h-screen bg-muted/30">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <div className="flex items-center gap-3"><Logo /><span className="rounded-full bg-primary px-2.5 py-0.5 text-xs text-primary-foreground">Super Admin</span></div>
          <Button asChild variant="ghost" size="sm"><Link to="/app">Mes espaces</Link></Button>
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
        <div className="mt-8 flex gap-2">
          {(["tenants", "flags"] as const).map((t) => <Button key={t} size="sm" variant={tab === t ? "default" : "outline"} className="rounded-full" onClick={() => setTab(t)}>{t === "tenants" ? "Entreprises" : "Feature flags"}</Button>)}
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

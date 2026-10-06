import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Globe, Search, Trash2, RefreshCw, Check } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { searchDomains, purchaseDomain, verifyDomain } from "@/lib/domains.functions";

export const Route = createFileRoute("/_authenticated/app/$slug/domains")({
  head: () => ({ meta: [{ title: "Domaines — ElooGo" }, { name: "description", content: "Achetez ou connectez votre nom de domaine." }, { property: "og:title", content: "Domaines — ElooGo" }, { property: "og:description", content: "Domaines personnalisés." }] }),
  component: Domains,
});

type Dom = { id: string; hostname: string; status: string; verify_token: string; source: string; created_at: string };
const STATUS: Record<string, [string, string]> = {
  active: ["Actif", "bg-success/15 text-success"], pending_dns: ["En attente des DNS", "bg-muted text-muted-foreground"], pending_a_record: ["Propriété vérifiée, pointage en attente", "bg-pink/15 text-pink"],
};

function Domains() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const search = useServerFn(searchDomains), buy = useServerFn(purchaseDomain), verify = useServerFn(verifyDomain);
  const [q, setQ] = useState(""); const [host, setHost] = useState("");
  const [res, setRes] = useState<{ results: { domain: string; available: boolean | null; price: number; currency: string }[]; registrar: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const { data } = useQuery({ queryKey: ["domains", tenant.id], queryFn: async () => ((await db.from("domains").select("*").eq("tenant_id", tenant.id).order("created_at")).data ?? []) as Dom[] });
  if (!can("settings.manage")) return <Forbidden />;
  const paid = tenant.plan_code !== "essentiel";
  const refresh = () => qc.invalidateQueries({ queryKey: ["domains", tenant.id] });

  async function doSearch(e: React.FormEvent) {
    e.preventDefault();
    const name = q.trim().toLowerCase().replace(/\..*$/, "").replace(/[^a-z0-9-]/g, "");
    if (name.length < 2) return toast.error("Saisissez au moins 2 caractères.");
    setBusy(true);
    try { setRes(await search({ data: { name } })); } catch { toast.error("Recherche indisponible, réessayez."); }
    setBusy(false);
  }
  async function doBuy(domain: string) {
    const r = await buy({ data: { tenantId: tenant.id, domain } });
    if (r.status === "not_configured") toast.info("L'achat de domaine n'est pas encore activé sur ElooGo. Vous pouvez déjà connecter un domaine acheté ailleurs.");
    else toast.info("Paiement du domaine bientôt disponible.");
  }
  async function connect(e: React.FormEvent) {
    e.preventDefault();
    const h = host.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(h)) return toast.error("Domaine invalide, par exemple : monentreprise.com");
    const { error } = await db.from("domains").insert({ tenant_id: tenant.id, hostname: h });
    if (error) return toast.error(error.message.includes("duplicate") ? "Ce domaine est déjà connecté." : friendlyError(error));
    setHost(""); refresh();
  }
  async function check(d: Dom) {
    const r = await verify({ data: { id: d.id } });
    toast[r.status === "active" ? "success" : "info"](r.status === "active" ? "Domaine actif" : "Enregistrements DNS pas encore détectés (la propagation peut prendre jusqu'à 72 h).");
    refresh();
  }

  return (
    <>
      <PageHeader title="Domaines" desc="Donnez à votre site une adresse à votre nom." />
      {!paid && <p className="mb-4 rounded-xl border border-pink/40 bg-pink/5 p-4 text-sm">Les domaines personnalisés sont inclus dans les plans Pro et Business. Votre site reste accessible sur eloogo.app/s/{tenant.slug}.</p>}
      <section className="rounded-2xl border bg-card p-5 shadow-soft">
        <h2 className="text-lg font-semibold">Acheter un domaine</h2>
        <form onSubmit={doSearch} className="mt-3 flex gap-2"><Input placeholder="Nom souhaité, par exemple : chezmama" value={q} onChange={(e) => setQ(e.target.value)} /><Button disabled={busy}><Search className="mr-1 h-4 w-4" />{busy ? "…" : "Rechercher"}</Button></form>
        {res && (
          <ul className="mt-4 divide-y">
            {res.results.map((r) => (
              <li key={r.domain} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span className="font-medium">{r.domain}</span>
                <span className="flex items-center gap-3">
                  {r.available === false ? <span className="text-muted-foreground">Déjà pris</span> : <>
                    <span className="font-semibold">{r.price} $/an</span>
                    <Button size="sm" disabled={!paid || r.available === null} onClick={() => doBuy(r.domain)}>{r.available === null ? "Inconnu" : "Acheter"}</Button></>}
                </span>
              </li>
            ))}
          </ul>
        )}
        {res && !res.registrar && <p className="mt-2 text-xs text-muted-foreground">L'achat direct n'est pas encore activé. La recherche de disponibilité fonctionne.</p>}
      </section>

      <section className="mt-6 rounded-2xl border bg-card p-5 shadow-soft">
        <h2 className="text-lg font-semibold">Connecter un domaine que vous avez déjà</h2>
        <form onSubmit={connect} className="mt-3 flex gap-2"><div className="flex-1 space-y-1"><Label htmlFor="h" className="sr-only">Domaine</Label><Input id="h" placeholder="monentreprise.com" value={host} onChange={(e) => setHost(e.target.value)} disabled={!paid} /></div><Button disabled={!paid}><Globe className="mr-1 h-4 w-4" />Connecter</Button></form>
        <ul className="mt-5 space-y-4">
          {data?.map((d) => { const [l, c] = STATUS[d.status] ?? [d.status, "bg-muted"]; return (
            <li key={d.id} className="rounded-xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{d.hostname}</p>
                <div className="flex items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${c}`}>{d.status === "active" && <Check className="mr-1 inline h-3 w-3" />}{l}</span>
                  <Button size="sm" variant="outline" onClick={() => check(d)}><RefreshCw className="mr-1 h-3.5 w-3.5" />Vérifier</Button>
                  <button aria-label="Supprimer" onClick={async () => { await db.from("domains").delete().eq("id", d.id); refresh(); }}><Trash2 className="h-4 w-4 text-muted-foreground" /></button></div></div>
              {d.status !== "active" && <div className="mt-3 overflow-x-auto"><p className="mb-2 text-xs text-muted-foreground">Ajoutez ces enregistrements chez votre fournisseur de domaine :</p>
                <table className="w-full min-w-[420px] text-left text-xs"><thead className="text-muted-foreground"><tr><th className="py-1">Type</th><th>Nom</th><th>Valeur</th></tr></thead>
                  <tbody className="font-mono"><tr><td className="py-1">A</td><td>@</td><td>185.158.133.1</td></tr><tr><td className="py-1">A</td><td>www</td><td>185.158.133.1</td></tr><tr><td className="py-1">TXT</td><td>_eloogo</td><td className="break-all">{d.verify_token}</td></tr></tbody></table></div>}
            </li>); })}
        </ul>
      </section>
    </>
  );
}

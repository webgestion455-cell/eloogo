import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Globe, Search, Trash2, RefreshCw, Check, Loader2, X } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { searchDomains, purchaseDomain, verifyDomain } from "@/lib/domains.functions";
import { paymentsConfigured } from "@/lib/payments.functions";
import { PaymentLogo } from "@/components/payments/PaymentLogos";

export const Route = createFileRoute("/_authenticated/app/$slug/domains")({
  head: () => ({ meta: [{ title: "Domaines — ElooGo" }, { name: "description", content: "Achetez ou connectez votre nom de domaine." }, { property: "og:title", content: "Domaines — ElooGo" }, { property: "og:description", content: "Domaines personnalisés." }] }),
  component: Domains,
});

type Dom = { id: string; hostname: string; status: string; verify_token: string; source: string; created_at: string; provider: string | null; expires_at: string | null; price: number | null };
type Quote = { domain: string; available: boolean | null; premium: boolean; price: number | null };
const STATUS: Record<string, [string, string]> = {
  active: ["Actif", "bg-success/15 text-success"], pending_dns: ["En attente des DNS", "bg-muted text-muted-foreground"], pending_a_record: ["Propriété vérifiée, pointage en attente", "bg-pink/15 text-pink"],
  awaiting_payment: ["Paiement en attente", "bg-muted text-muted-foreground"], registering: ["Enregistrement en cours", "bg-pink/15 text-pink"], failed_refund: ["Échec — remboursement en cours", "bg-destructive/15 text-destructive"],
};
const ERR: Record<string, string> = {
  plan_required: "Les domaines sont inclus dans les plans Pro et Business.", not_configured: "L'achat de domaine n'est pas encore activé sur ElooGo.",
  unavailable: "Ce domaine n'est plus disponible.", provider_not_configured: "Ce moyen de paiement n'est pas encore activé.",
};

function Domains() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const search = useServerFn(searchDomains), buy = useServerFn(purchaseDomain), verify = useServerFn(verifyDomain), cfg = useServerFn(paymentsConfigured);
  const [q, setQ] = useState(""); const [host, setHost] = useState("");
  const [res, setRes] = useState<{ status: string; results: Quote[] } | null>(null);
  const [busy, setBusy] = useState(false); const [pick, setPick] = useState<Quote | null>(null); const [paying, setPaying] = useState<string | null>(null);
  const { data } = useQuery({ queryKey: ["domains", tenant.id], queryFn: async () => ((await db.from("domains").select("*").eq("tenant_id", tenant.id).order("created_at")).data ?? []) as Dom[], refetchInterval: (qr) => (qr.state.data?.some((d) => d.status === "registering" || d.status === "awaiting_payment") ? 8000 : false) });
  const { data: pay } = useQuery({ queryKey: ["pay-cfg"], queryFn: () => cfg() });
  if (!can("settings.manage")) return <Forbidden />;
  const paid = tenant.plan_code !== "essentiel";
  const refresh = () => qc.invalidateQueries({ queryKey: ["domains", tenant.id] });

  async function doSearch(e: React.FormEvent) {
    e.preventDefault();
    if (q.trim().length < 2) return toast.error("Saisissez au moins 2 caractères.");
    setBusy(true); setPick(null);
    try {
      const r = await search({ data: { query: q } });
      setRes(r);
      if (r.status === "error") toast.error("Le service de domaines ne répond pas, réessayez dans un instant.");
    } catch { toast.error("Nom de domaine invalide. Exemple : monentreprise.com"); }
    setBusy(false);
  }
  async function doPay(provider: "stripe" | "paypal" | "fedapay") {
    if (!pick) return;
    setPaying(provider);
    try {
      const r = await buy({ data: { tenantId: tenant.id, domain: pick.domain, provider, origin: window.location.origin } });
      if (r.status === "redirect") { toast.success("Redirection vers le paiement sécurisé…"); window.location.href = r.url; return; }
      toast.error(ERR[r.status] ?? "Achat impossible pour le moment.");
    } catch { toast.error("Le paiement n'a pas pu démarrer. Réessayez."); }
    setPaying(null);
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
  const methods = [
    { id: "stripe" as const, label: "Carte bancaire", on: pay?.stripe, show: pay?.visible.card !== false },
    { id: "paypal" as const, label: "PayPal", on: pay?.paypal, show: pay?.visible.paypal !== false },
    { id: "fedapay" as const, label: "Mobile Money", on: pay?.fedapay, show: pay?.visible.mobile_money !== false },
  ].filter((m) => m.show);

  return (
    <>
      <PageHeader title="Domaines" desc="Donnez à votre site une adresse à votre nom." />
      {!paid && <p className="mb-4 rounded-xl border border-pink/40 bg-pink/5 p-4 text-sm">Les domaines personnalisés sont inclus dans les plans Pro et Business. Votre site reste accessible sur eloogo.app/s/{tenant.slug}.</p>}
      <section className="rounded-2xl border bg-card p-5 shadow-soft">
        <h2 className="text-lg font-semibold">Acheter un domaine</h2>
        <p className="mt-1 text-xs text-muted-foreground">Disponibilité et prix en temps réel. Le domaine est enregistré et géré par ElooGo pour vous, renouvelé chaque année.</p>
        <form onSubmit={doSearch} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <div className="flex-1"><Label htmlFor="dq" className="sr-only">Domaine recherché</Label><Input id="dq" placeholder="Nom ou domaine, par exemple : monentreprise.com" value={q} onChange={(e) => setQ(e.target.value)} maxLength={253} /></div>
          <Button disabled={busy}>{busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Search className="mr-1 h-4 w-4" />}Rechercher</Button>
        </form>
        {res?.status === "not_configured" && <p className="mt-3 text-sm text-muted-foreground">L'achat de domaine n'est pas encore activé. Vous pouvez déjà connecter un domaine acheté ailleurs.</p>}
        {res && res.results.length > 0 && (
          <ul className="mt-4 divide-y">
            {res.results.map((r) => (
              <li key={r.domain} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <span className="break-all font-medium">{r.domain}</span>
                <span className="flex items-center gap-3">
                  {r.available && r.price != null ? <>
                    <span className="font-semibold">{r.price} $ / an</span>
                    <Button size="sm" disabled={!paid} onClick={() => setPick(r)}>Acheter</Button></>
                    : <span className="text-muted-foreground">{r.premium ? "Premium, non disponible" : r.available === false ? "Déjà pris" : "Indisponible"}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
        {pick && (
          <div className="mt-4 rounded-xl border border-pink/40 bg-pink/5 p-4 animate-in fade-in slide-in-from-bottom-2">
            <div className="flex items-start justify-between gap-2">
              <div><p className="font-semibold break-all">{pick.domain}</p><p className="text-sm text-muted-foreground">{pick.price} $ pour 1 an. Prix revérifié avant le paiement.</p></div>
              <button aria-label="Fermer" onClick={() => setPick(null)}><X className="h-4 w-4" /></button>
            </div>
            <p className="mt-3 text-xs font-medium">Choisissez votre moyen de paiement</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {methods.map((m) => (
                <Button key={m.id} variant="outline" disabled={!m.on || paying !== null} onClick={() => doPay(m.id)} className="justify-start">
                  {paying === m.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PaymentLogo method={m.id === "stripe" ? "card" : m.id} className="mr-2 h-6 w-9" />}{m.label}{!m.on && <span className="ml-auto text-[10px] text-muted-foreground">pas encore activé</span>}
                </Button>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Le domaine est enregistré automatiquement dès que le paiement est confirmé.</p>
          </div>
        )}
      </section>

      <section className="mt-6 rounded-2xl border bg-card p-5 shadow-soft">
        <h2 className="text-lg font-semibold">Mes domaines et connexion d'un domaine existant</h2>
        <form onSubmit={connect} className="mt-3 flex flex-col gap-2 sm:flex-row"><div className="flex-1 space-y-1"><Label htmlFor="h" className="sr-only">Domaine</Label><Input id="h" placeholder="monentreprise.com" value={host} onChange={(e) => setHost(e.target.value)} disabled={!paid} /></div><Button disabled={!paid}><Globe className="mr-1 h-4 w-4" />Connecter</Button></form>
        <ul className="mt-5 space-y-4">
          {data?.map((d) => { const [l, c] = STATUS[d.status] ?? [d.status, "bg-muted"]; const order = ["awaiting_payment", "registering", "failed_refund"].includes(d.status); return (
            <li key={d.id} className="rounded-xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><p className="break-all font-semibold">{d.hostname}</p>
                  {d.provider === "cloudflare" && <p className="text-xs text-muted-foreground">Acheté via ElooGo{d.expires_at ? ` · expire le ${new Date(d.expires_at).toLocaleDateString("fr-FR")}` : ""}</p>}</div>
                <div className="flex items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${c}`}>{d.status === "active" && <Check className="mr-1 inline h-3 w-3" />}{d.status === "registering" && <Loader2 className="mr-1 inline h-3 w-3 animate-spin" />}{l}</span>
                  {!order && <Button size="sm" variant="outline" onClick={() => check(d)}><RefreshCw className="mr-1 h-3.5 w-3.5" />Vérifier</Button>}
                  {d.status !== "registering" && d.provider !== "cloudflare" || d.status === "awaiting_payment" ? <button aria-label="Supprimer" onClick={async () => { await db.from("domains").delete().eq("id", d.id); refresh(); }}><Trash2 className="h-4 w-4 text-muted-foreground" /></button> : null}</div></div>
              {!order && d.status !== "active" && <div className="mt-3 overflow-x-auto"><p className="mb-2 text-xs text-muted-foreground">{d.provider === "cloudflare" ? "Nous configurons ces enregistrements pour vous ; cliquez sur Vérifier dans quelques minutes." : "Ajoutez ces enregistrements chez votre fournisseur de domaine :"}</p>
                <table className="w-full min-w-[420px] text-left text-xs"><thead className="text-muted-foreground"><tr><th className="py-1">Type</th><th>Nom</th><th>Valeur</th></tr></thead>
                  <tbody className="font-mono"><tr><td className="py-1">CNAME</td><td>@</td><td>eloogo.app</td></tr><tr><td className="py-1">CNAME</td><td>www</td><td>eloogo.app</td></tr><tr><td className="py-1">TXT</td><td>_eloogo</td><td className="break-all">{d.verify_token}</td></tr></tbody></table></div>}
              {d.status === "failed_refund" && <p className="mt-2 text-xs text-destructive">Le domaine n'a pas pu être enregistré (pris entre-temps ou prix modifié). Vous serez remboursé ; contactez contact@eloogo.app si besoin.</p>}
            </li>); })}
        </ul>
      </section>
    </>
  );
}

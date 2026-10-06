import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, Download, Wallet, CheckCircle2, Circle, Trash2 } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { formatMoney } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/app/$slug/finance")({
  head: () => ({ meta: [{ title: "Finance — ElooGo" }, { name: "description", content: "Portefeuille, encaissements, dépenses et rapprochement." }, { property: "og:title", content: "Finance — ElooGo" }, { property: "og:description", content: "Module fintech." }] }),
  component: Finance,
});

type Entry = { id: string; kind: string; amount: number; currency: string; method: string | null; reference: string | null; label: string; reconciled: boolean; occurred_at: string };
const KINDS: Record<string, [string, 1 | -1]> = { income: ["Encaissement", 1], expense: ["Dépense", -1], refund: ["Remboursement", -1], payout: ["Retrait", -1], fee: ["Frais", -1] };
const METHODS: Record<string, string> = { cash: "Espèces", mobile_money: "Mobile Money", card: "Carte", transfer: "Virement", paypal: "PayPal" };

function Finance() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const [f, setF] = useState({ kind: "income", amount: "", method: "cash", label: "", reference: "", occurred_at: new Date().toISOString().slice(0, 10) });
  const [period, setPeriod] = useState(30);
  const { data } = useQuery({ queryKey: ["ledger", tenant.id], queryFn: async () => ((await db.from("ledger_entries").select("*").eq("tenant_id", tenant.id).order("occurred_at", { ascending: false }).limit(1000)).data ?? []) as Entry[] });
  const rows = useMemo(() => (data ?? []).filter((e) => Date.now() - new Date(e.occurred_at).getTime() <= period * 864e5), [data, period]);
  const sum = (pred: (e: Entry) => boolean) => rows.filter(pred).reduce((s, e) => s + Number(e.amount) * (KINDS[e.kind]?.[1] ?? 1), 0);
  const balance = (data ?? []).reduce((s, e) => s + Number(e.amount) * (KINDS[e.kind]?.[1] ?? 1), 0);
  const income = sum((e) => e.kind === "income"), out = -sum((e) => e.kind !== "income");
  const byMethod = Object.entries(rows.filter((e) => e.kind === "income").reduce<Record<string, number>>((a, e) => { const k = e.method ?? "autre"; a[k] = (a[k] ?? 0) + Number(e.amount); return a; }, {}));
  const money = (n: number) => formatMoney(n, tenant.currency);
  if (!can("billing.manage")) return <Forbidden />;
  const refresh = () => qc.invalidateQueries({ queryKey: ["ledger", tenant.id] });

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(f.amount);
    if (!(amount > 0) || !f.label.trim()) return toast.error("Montant et libellé obligatoires.");
    const { error } = await db.from("ledger_entries").insert({ tenant_id: tenant.id, kind: f.kind, amount, currency: tenant.currency, method: f.method, label: f.label.trim(), reference: f.reference || null, occurred_at: new Date(f.occurred_at).toISOString() });
    if (error) return toast.error(friendlyError(error));
    setF({ ...f, amount: "", label: "", reference: "" }); refresh(); toast.success("Opération enregistrée");
  }
  function exportCsv() {
    const head = "date;type;libelle;moyen;reference;montant;devise;rapproche";
    const body = rows.map((e) => [e.occurred_at.slice(0, 10), KINDS[e.kind]?.[0], e.label, METHODS[e.method ?? ""] ?? "", e.reference ?? "", (Number(e.amount) * (KINDS[e.kind]?.[1] ?? 1)).toString(), e.currency, e.reconciled ? "oui" : "non"].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";"));
    const url = URL.createObjectURL(new Blob(["\ufeff" + [head, ...body].join("\n")], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: `releve-${tenant.slug}.csv` }).click();
  }

  return (
    <>
      <PageHeader title="Finance" desc="Votre portefeuille : encaissements, dépenses, rapprochement et relevés." />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="relative overflow-hidden rounded-2xl bg-foreground p-6 text-background shadow-deep sm:col-span-1">
          <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-pink opacity-40 blur-2xl" />
          <Wallet className="relative h-5 w-5 opacity-70" /><p className="relative mt-4 text-xs uppercase tracking-widest opacity-70">Solde du portefeuille</p>
          <p className="relative mt-1 text-3xl font-semibold tabular-nums">{money(balance)}</p>
        </div>
        <div className="rounded-2xl border bg-card p-6"><ArrowDownLeft className="h-5 w-5 text-success" /><p className="mt-4 text-xs text-muted-foreground">Entrées ({period} j)</p><p className="text-2xl font-semibold tabular-nums">{money(income)}</p></div>
        <div className="rounded-2xl border bg-card p-6"><ArrowUpRight className="h-5 w-5 text-pink" /><p className="mt-4 text-xs text-muted-foreground">Sorties ({period} j)</p><p className="text-2xl font-semibold tabular-nums">{money(out)}</p></div>
      </div>

      {byMethod.length > 0 && <div className="mt-4 rounded-2xl border bg-card p-5"><p className="text-sm font-semibold">Encaissements par moyen de paiement</p>
        <div className="mt-3 space-y-2">{byMethod.map(([m, v]) => <div key={m} className="text-xs"><div className="flex justify-between"><span>{METHODS[m] ?? m}</span><span className="tabular-nums">{money(v)}</span></div><div className="mt-1 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-pink transition-all duration-700" style={{ width: `${(v / income) * 100}%` }} /></div></div>)}</div></div>}

      <form onSubmit={add} className="mt-6 grid gap-3 rounded-2xl border bg-card p-5 sm:grid-cols-2 lg:grid-cols-6">
        <div className="space-y-1"><Label>Type</Label><select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(KINDS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div className="space-y-1"><Label>Montant ({tenant.currency})</Label><Input type="number" min={0} step="any" placeholder="0" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></div>
        <div className="space-y-1 lg:col-span-2"><Label>Libellé</Label><Input placeholder="Ex. vente du jour, loyer, fournisseur" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></div>
        <div className="space-y-1"><Label>Moyen</Label><select className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{Object.entries(METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div className="space-y-1"><Label>Date</Label><Input type="date" value={f.occurred_at} onChange={(e) => setF({ ...f, occurred_at: e.target.value })} /></div>
        <div className="space-y-1 sm:col-span-2 lg:col-span-5"><Label>Référence (facultatif)</Label><Input placeholder="N° de transaction Mobile Money, facture…" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></div>
        <Button className="self-end">Enregistrer</Button>
      </form>

      <section className="mt-6 rounded-2xl border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4"><p className="font-semibold">Relevé</p>
          <div className="flex gap-2">{[7, 30, 90, 365].map((p) => <Button key={p} size="sm" variant={period === p ? "default" : "outline"} onClick={() => setPeriod(p)}>{p} j</Button>)}<Button size="sm" variant="outline" onClick={exportCsv}><Download className="mr-1 h-4 w-4" />CSV</Button></div></div>
        <ul className="divide-y">
          {rows.map((e) => { const sign = KINDS[e.kind]?.[1] ?? 1; return (
            <li key={e.id} className="flex items-center gap-3 p-4 text-sm">
              <button onClick={async () => { await db.from("ledger_entries").update({ reconciled: !e.reconciled }).eq("id", e.id); refresh(); }} aria-label={e.reconciled ? "Rapproché" : "Marquer comme rapproché"} title="Rapprochement">
                {e.reconciled ? <CheckCircle2 className="h-5 w-5 text-success" /> : <Circle className="h-5 w-5 text-muted-foreground" />}</button>
              <div className="min-w-0 flex-1"><p className="truncate font-medium">{e.label}</p><p className="truncate text-xs text-muted-foreground">{new Date(e.occurred_at).toLocaleDateString("fr-FR")} · {KINDS[e.kind]?.[0]} · {METHODS[e.method ?? ""] ?? ""}{e.reference ? ` · ${e.reference}` : ""}</p></div>
              <p className={`shrink-0 font-semibold tabular-nums ${sign > 0 ? "text-success" : ""}`}>{sign > 0 ? "+" : "−"}{money(Number(e.amount))}</p>
              <button aria-label="Supprimer" onClick={async () => { await db.from("ledger_entries").delete().eq("id", e.id); refresh(); }}><Trash2 className="h-4 w-4 text-muted-foreground" /></button>
            </li>); })}
          {rows.length === 0 && <li className="p-8 text-center text-sm text-muted-foreground">Aucune opération sur la période.</li>}
        </ul>
      </section>
    </>
  );
}

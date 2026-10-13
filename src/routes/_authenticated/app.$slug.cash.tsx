import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Banknote, CircleAlert, CircleCheck, Clock3, Plus, Wallet } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney, formatDateTime } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/app/$slug/cash")({
  head: () => ({ meta: [{ title: "Caisse — ElooGo" }, { name: "description", content: "Ouverture, encaissements et clôture de caisse." }] }),
  component: RestaurantCash,
});

function RestaurantCash() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const [openingCash, setOpeningCash] = useState("0");
  const [closingCash, setClosingCash] = useState("");
  const [closeNotes, setCloseNotes] = useState("");
  const [manual, setManual] = useState({ kind: "cash_out", amount: "", description: "" });
  const { data, isLoading } = useQuery({
    queryKey: ["restaurant-cash", tenant.id],
    queryFn: async () => {
      const [shifts, movements] = await Promise.all([
        db.from("restaurant_cash_shifts").select("*").eq("tenant_id", tenant.id).order("opened_at", { ascending: false }).limit(20),
        db.from("restaurant_cash_movements").select("*").eq("tenant_id", tenant.id).order("created_at", { ascending: false }).limit(100),
      ]);
      if (shifts.error) throw shifts.error;
      if (movements.error) throw movements.error;
      const shiftRows = shifts.data ?? [];
      return { shifts: shiftRows, movements: movements.data ?? [], active: shiftRows.find((x) => x.status === "open") ?? null };
    },
  });
  if (!can("cash.manage")) return <Forbidden />;

  const active = data?.active;
  const movements = (data?.movements ?? []).filter((m) => m.shift_id === active?.id);
  const cashExpected = Number(active?.opening_cash ?? 0) + movements.reduce((sum, m) => {
    if (m.kind === "cash_in") return sum + Number(m.amount);
    if (m.kind === "cash_out" || (m.kind === "refund" && m.method === "cash")) return sum - Number(m.amount);
    if (m.kind === "sale" && m.method === "cash") return sum + Number(m.amount);
    return sum;
  }, 0);
  const cashSales = movements.filter((m) => m.kind === "sale" && m.method === "cash").reduce((sum, m) => sum + Number(m.amount), 0);
  const otherSales = movements.filter((m) => m.kind === "sale" && m.method !== "cash").reduce((sum, m) => sum + Number(m.amount), 0);
  const money = (amount: number) => formatMoney(amount, tenant.currency, tenant.locale);
  const refresh = () => qc.invalidateQueries({ queryKey: ["restaurant-cash", tenant.id] });

  async function openShift() {
    const opening = Number(openingCash);
    if (!Number.isFinite(opening) || opening < 0) return toast.error("Le fond de caisse doit être positif ou nul.");
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return toast.error("Votre session a expiré. Reconnectez-vous.");
    const { error } = await db.from("restaurant_cash_shifts").insert({
      tenant_id: tenant.id, opened_by: auth.user.id, opening_cash: opening, status: "open",
    });
    if (error) return toast.error(friendlyError(error));
    setClosingCash("");
    toast.success("Session de caisse ouverte.");
    refresh();
  }

  async function addManualMovement() {
    const amount = Number(manual.amount);
    if (!active) return toast.error("Ouvrez d'abord une session de caisse.");
    if (!Number.isFinite(amount) || amount <= 0 || manual.description.trim().length < 2) return toast.error("Renseignez un montant positif et un motif.");
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await db.from("restaurant_cash_movements").insert({
      tenant_id: tenant.id, shift_id: active.id, kind: manual.kind, method: "cash",
      amount, description: manual.description.trim(), created_by: auth.user?.id ?? null,
    });
    if (error) return toast.error(friendlyError(error));
    setManual({ ...manual, amount: "", description: "" });
    toast.success(manual.kind === "cash_in" ? "Entrée de caisse enregistrée." : "Sortie de caisse enregistrée.");
    refresh();
  }

  async function closeShift() {
    const closing = Number(closingCash);
    if (!active) return toast.error("Aucune session de caisse ouverte.");
    if (!closingCash.trim() || !Number.isFinite(closing) || closing < 0) return toast.error("Saisissez le montant réellement compté.");
    const { data: result, error } = await db.rpc("close_restaurant_cash_shift", {
      p_shift_id: active.id, p_closing_cash: closing, p_notes: closeNotes.trim(),
    });
    if (error) return toast.error(friendlyError(error));
    const summary = result as { expected_cash?: number; difference?: number } | null;
    toast.success(`Caisse clôturée. Écart : ${money(Number(summary?.difference ?? 0))}.`);
    setCloseNotes("");
    setClosingCash("");
    refresh();
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Caisse & clôture" desc="Ouvrez une session, suivez les espèces réellement encaissées et clôturez avec un rapprochement du montant attendu." />
      {active ? <div className="flex flex-col gap-4 rounded-2xl border border-primary/30 bg-card p-5 sm:flex-row sm:items-center sm:justify-between"><div><div className="flex items-center gap-2 font-semibold"><CircleCheck className="h-5 w-5 text-success" /> Session ouverte</div><p className="mt-1 text-sm text-muted-foreground">Ouverte le {formatDateTime(active.opened_at)} · Fond de caisse : {money(Number(active.opening_cash))}</p></div><div className="text-left sm:text-right"><p className="text-sm text-muted-foreground">Espèces théoriques</p><p className="text-2xl font-bold">{money(cashExpected)}</p></div></div> :
        <section className="rounded-2xl border bg-card p-5"><h2 className="text-lg font-semibold">Ouvrir une session</h2><p className="mb-4 text-sm text-muted-foreground">Comptez les espèces présentes dans le tiroir avant le début du service.</p><div className="flex max-w-xl flex-col gap-3 sm:flex-row sm:items-end"><div className="flex-1 space-y-1.5"><Label htmlFor="opening-cash">Fond de caisse ({tenant.currency})</Label><Input id="opening-cash" type="number" min="0" step="0.01" value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} /></div><Button onClick={openShift}><Wallet className="mr-2 h-4 w-4" />Ouvrir la caisse</Button></div></section>}

      {active && <>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">Ventes en espèces</p><p className="mt-1 text-xl font-bold">{money(cashSales)}</p></div>
          <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">Autres paiements</p><p className="mt-1 text-xl font-bold">{money(otherSales)}</p></div>
          <div className="rounded-xl border bg-card p-4"><p className="text-sm text-muted-foreground">Écart au comptage</p><p className="mt-1 text-xl font-bold">{closingCash.trim() ? money(Number(closingCash) - cashExpected) : "—"}</p></div>
        </div>
        <div className="grid gap-6 xl:grid-cols-2">
          <section className="space-y-4 rounded-2xl border bg-card p-5"><div><h2 className="text-lg font-semibold">Entrée ou sortie d'espèces</h2><p className="text-sm text-muted-foreground">Enregistrez les apports de monnaie, dépenses et retraits du tiroir.</p></div>
            <div className="space-y-1.5"><Label htmlFor="cash-movement-type">Type de mouvement</Label><select id="cash-movement-type" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={manual.kind} onChange={(e) => setManual({ ...manual, kind: e.target.value })}><option value="cash_out">Sortie / dépense</option><option value="cash_in">Entrée de monnaie</option></select></div>
            <div className="space-y-1.5"><Label htmlFor="cash-movement-amount">Montant ({tenant.currency})</Label><Input id="cash-movement-amount" type="number" min="0.01" step="0.01" value={manual.amount} onChange={(e) => setManual({ ...manual, amount: e.target.value })} /></div>
            <div className="space-y-1.5"><Label htmlFor="cash-movement-description">Motif / justificatif</Label><Input id="cash-movement-description" maxLength={200} value={manual.description} onChange={(e) => setManual({ ...manual, description: e.target.value })} placeholder="Ex. achat de glaçons, monnaie supplémentaire…" /></div>
            <Button onClick={addManualMovement}><Plus className="mr-2 h-4 w-4" />Enregistrer le mouvement</Button>
          </section>
          <section className="space-y-4 rounded-2xl border bg-card p-5"><div><h2 className="text-lg font-semibold">Clôturer la caisse</h2><p className="text-sm text-muted-foreground">Comptez le tiroir, puis comparez le montant réel au montant théorique.</p></div>
            <div className="rounded-xl bg-muted/40 p-4"><p className="text-sm text-muted-foreground">Montant attendu</p><p className="text-2xl font-bold">{money(cashExpected)}</p></div>
            <div className="space-y-1.5"><Label htmlFor="closing-cash">Espèces réellement comptées ({tenant.currency})</Label><Input id="closing-cash" type="number" min="0" step="0.01" value={closingCash} onChange={(e) => setClosingCash(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="closing-notes">Commentaire sur l'écart (optionnel)</Label><Input id="closing-notes" maxLength={500} value={closeNotes} onChange={(e) => setCloseNotes(e.target.value)} placeholder="Explication d'un écart éventuel" /></div>
            {closingCash.trim() && Number(closingCash) !== cashExpected && <p className="flex items-center gap-2 text-sm text-warning"><CircleAlert className="h-4 w-4" />Écart constaté : {money(Number(closingCash) - cashExpected)}</p>}
            <Button onClick={closeShift}><Banknote className="mr-2 h-4 w-4" />Clôturer et enregistrer l'écart</Button>
          </section>
        </div>
        <section className="rounded-2xl border bg-card p-5"><h2 className="mb-3 text-lg font-semibold">Mouvements de la session</h2><div className="space-y-2">{movements.map((m) => <div key={m.id} className="flex items-start justify-between gap-3 border-b py-2 text-sm"><div><p className="font-medium">{m.description}</p><p className="text-xs text-muted-foreground">{formatDateTime(m.created_at)} · {m.method === "cash" ? "Espèces" : m.method === "mobile_money" ? "Mobile Money" : m.method === "card" ? "Carte bancaire" : "Virement"}</p></div><p className="font-semibold">{m.kind === "cash_out" || m.kind === "refund" ? "−" : "+"}{money(Number(m.amount))}</p></div>)}{movements.length === 0 && <p className="text-sm text-muted-foreground">Aucun mouvement pour le moment.</p>}</div></section>
      </>}

      <section className="rounded-2xl border bg-card p-5"><div className="mb-3 flex items-center gap-2"><Clock3 className="h-5 w-5" /><h2 className="text-lg font-semibold">Historique des clôtures</h2></div><div className="overflow-x-auto"><table className="w-full text-sm"><thead className="bg-muted/50"><tr><th className="p-3 text-left">Ouverture</th><th className="p-3 text-right">Fond initial</th><th className="p-3 text-right">Attendu</th><th className="p-3 text-right">Compté</th><th className="p-3 text-right">Écart</th></tr></thead><tbody>{(data?.shifts ?? []).filter((s) => s.status === "closed").map((s) => <tr key={s.id} className="border-t"><td className="p-3">{formatDateTime(s.opened_at)}</td><td className="p-3 text-right">{money(Number(s.opening_cash))}</td><td className="p-3 text-right">{money(Number(s.expected_cash ?? 0))}</td><td className="p-3 text-right">{money(Number(s.closing_cash ?? 0))}</td><td className={`p-3 text-right font-semibold ${Number(s.difference) === 0 ? "text-success" : "text-destructive"}`}>{money(Number(s.difference ?? 0))}</td></tr>)}{!isLoading && (data?.shifts ?? []).filter((s) => s.status === "closed").length === 0 && <tr><td colSpan={5} className="p-4 text-center text-muted-foreground">Aucune clôture enregistrée.</td></tr>}</tbody></table></div></section>
    </div>
  );
}

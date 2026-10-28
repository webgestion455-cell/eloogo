import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  FileText,
  Wallet,
  CheckCircle2,
  Circle,
  Clock,
  AlertCircle,
  XCircle,
  Smartphone,
  Building2,
  Plus,
  Trash2,
  RefreshCw,
  Send,
  X,
  CreditCard,
  Banknote,
} from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { formatMoney, statusText } from "@/lib/i18n";
import { exportTableToPdf } from "@/lib/pdf-export";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/app/$slug/finance")({
  head: () => ({
    meta: [
      { title: "Finance & Retraits — ElooGo" },
      { name: "description", content: "Portefeuille, demandes de reversements, grand livre et trésorerie." },
    ],
  }),
  component: Finance,
});

type Entry = {
  id: string;
  kind: string;
  amount: number;
  currency: string;
  method: string | null;
  reference: string | null;
  label: string;
  reconciled: boolean;
  occurred_at: string;
};

type PayoutRequest = {
  id: string;
  tenant_id: string;
  amount: number;
  currency: string;
  method: "mobile_money" | "bank_transfer";
  recipient_phone: string | null;
  recipient_operator: string | null;
  recipient_name: string;
  bank_name: string | null;
  bank_iban: string | null;
  status: "pending" | "approved" | "processing" | "completed" | "rejected";
  reference: string | null;
  rejection_reason: string | null;
  processed_at: string | null;
  created_at: string;
};

const KINDS: Record<string, [string, 1 | -1]> = {
  income: ["Encaissement", 1],
  expense: ["Dépense", -1],
  refund: ["Remboursement", -1],
  payout: ["Retrait", -1],
  fee: ["Frais", -1],
};

const METHODS: Record<string, string> = {
  cash: "Espèces",
  mobile_money: "Mobile Money",
  card: "Carte bancaire",
  transfer: "Virement",
  paypal: "PayPal",
};

const STATUS_BADGES: Record<
  PayoutRequest["status"],
  { label: string; variant: "default" | "secondary" | "destructive" | "outline"; icon: any; color: string }
> = {
  pending: { label: "En attente", variant: "secondary", icon: Clock, color: "text-amber-600 bg-amber-500/10 border-amber-500/20" },
  approved: { label: "Approuvé", variant: "secondary", icon: CheckCircle2, color: "text-blue-600 bg-blue-500/10 border-blue-500/20" },
  processing: { label: "En cours de virement", variant: "secondary", icon: RefreshCw, color: "text-purple-600 bg-purple-500/10 border-purple-500/20" },
  completed: { label: "Viré / Payé", variant: "default", icon: CheckCircle2, color: "text-emerald-600 bg-emerald-500/10 border-emerald-500/20" },
  rejected: { label: "Rejeté", variant: "destructive", icon: XCircle, color: "text-red-600 bg-red-500/10 border-red-500/20" },
};

function Finance() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();

  const [tab, setTab] = useState<"payouts" | "ledger" | "new_entry">("payouts");
  const [period, setPeriod] = useState(30);
  const [payoutModalOpen, setPayoutModalOpen] = useState(false);
  const [submittingPayout, setSubmittingPayout] = useState(false);

  // Coordonnées de paiement configurées dans les paramètres
  const s = ((tenant as any).settings ?? {}) as Record<string, any>;
  const defaultMethod = (s.payout_method as "mobile_money" | "bank_transfer") ?? "mobile_money";

  // Formulaire de demande de retrait
  const [payoutForm, setPayoutForm] = useState({
    amount: "",
    method: defaultMethod,
    operator: String(s.payout_operator ?? "MTN Bénin"),
    phone: String(s.payout_phone ?? tenant.phone ?? ""),
    recipient_name: String(s.payout_recipient_name ?? tenant.name ?? ""),
    bank_name: String(s.payout_bank_name ?? ""),
    bank_iban: String(s.payout_iban ?? ""),
  });

  // Formulaire d'écriture manuelle au grand livre
  const [f, setF] = useState({
    kind: "income",
    amount: "",
    method: "cash",
    label: "",
    reference: "",
    occurred_at: new Date().toISOString().slice(0, 10),
  });

  // 1. Récupération du grand livre
  const { data: ledgerEntries, isLoading: ledgerLoading } = useQuery({
    queryKey: ["ledger", tenant.id],
    queryFn: async () => {
      const { data, error } = await db
        .from("ledger_entries")
        .select("*")
        .eq("tenant_id", tenant.id)
        .order("occurred_at", { ascending: false })
        .limit(1000);
      if (error) throw error;
      return (data ?? []) as Entry[];
    },
  });

  // 2. Récupération des demandes de retraits
  const { data: payoutRequests, isLoading: payoutsLoading } = useQuery({
    queryKey: ["payout_requests", tenant.id],
    queryFn: async () => {
      const { data, error } = await db
        .from("payout_requests")
        .select("*")
        .eq("tenant_id", tenant.id)
        .order("created_at", { ascending: false });
      if (error) {
        console.warn("payout_requests query error:", error);
        return [] as PayoutRequest[];
      }
      return (data ?? []) as PayoutRequest[];
    },
  });

  if (!can("billing.manage")) return <Forbidden />;

  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: ["ledger", tenant.id] });
    qc.invalidateQueries({ queryKey: ["payout_requests", tenant.id] });
  };

  const money = (n: number) => formatMoney(n, tenant.currency);

  // Filtrage du relevé par période
  const rows = useMemo(
    () => (ledgerEntries ?? []).filter((e) => Date.now() - new Date(e.occurred_at).getTime() <= period * 864e5),
    [ledgerEntries, period]
  );

  // Calculs financiers
  const totalLedger = (ledgerEntries ?? []).reduce(
    (sum, e) => sum + Number(e.amount) * (KINDS[e.kind]?.[1] ?? 1),
    0
  );

  // Payouts en attente ou en cours (qui immobilisent le solde)
  const pendingPayoutsTotal = (payoutRequests ?? [])
    .filter((p) => p.status === "pending" || p.status === "approved" || p.status === "processing")
    .reduce((sum, p) => sum + Number(p.amount), 0);

  // Payouts terminés
  const completedPayoutsTotal = (payoutRequests ?? [])
    .filter((p) => p.status === "completed")
    .reduce((sum, p) => sum + Number(p.amount), 0);

  // Solde disponible au retrait = Solde du grand livre moins les demandes en cours
  const availableBalance = Math.max(0, totalLedger - pendingPayoutsTotal);

  // Entrées et sorties sur la période sélectionnée
  const incomePeriod = rows.filter((e) => e.kind === "income").reduce((s, e) => s + Number(e.amount), 0);
  const outPeriod = rows.filter((e) => e.kind !== "income").reduce((s, e) => s + Number(e.amount), 0);

  // Enregistrer une écriture manuelle
  async function addEntry(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(f.amount);
    if (!(amount > 0) || !f.label.trim()) return toast.error("Montant et libellé obligatoires.");

    const { error } = await db.from("ledger_entries").insert({
      tenant_id: tenant.id,
      kind: f.kind,
      amount,
      currency: tenant.currency,
      method: f.method,
      label: f.label.trim(),
      reference: f.reference || null,
      occurred_at: new Date(f.occurred_at).toISOString(),
    });

    if (error) return toast.error(friendlyError(error));
    setF({ ...f, amount: "", label: "", reference: "" });
    refreshAll();
    toast.success("Opération comptable enregistrée avec succès !");
    setTab("ledger");
  }

  // Soumettre une demande de retrait
  async function submitPayout(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(payoutForm.amount);
    if (!(amount > 0)) return toast.error("Veuillez saisir un montant valide.");
    if (amount > availableBalance) {
      return toast.error(`Le montant demandé dépasse votre solde disponible (${money(availableBalance)}).`);
    }
    if (amount < 1000 && tenant.currency === "XOF") {
      return toast.error("Le montant minimum de retrait est de 1 000 FCFA.");
    }

    if (payoutForm.method === "mobile_money") {
      if (!payoutForm.phone.trim()) return toast.error("Numéro Mobile Money obligatoire.");
      if (!payoutForm.recipient_name.trim()) return toast.error("Nom complet du bénéficiaire obligatoire.");
    } else {
      if (!payoutForm.bank_iban.trim()) return toast.error("IBAN / Numéro de compte bancaire obligatoire.");
      if (!payoutForm.recipient_name.trim()) return toast.error("Nom du titulaire du compte obligatoire.");
    }

    setSubmittingPayout(true);
    const { error } = await db.from("payout_requests").insert({
      tenant_id: tenant.id,
      amount,
      currency: tenant.currency,
      method: payoutForm.method,
      recipient_phone: payoutForm.method === "mobile_money" ? payoutForm.phone.trim() : null,
      recipient_operator: payoutForm.method === "mobile_money" ? payoutForm.operator : null,
      recipient_name: payoutForm.recipient_name.trim(),
      bank_name: payoutForm.method === "bank_transfer" ? payoutForm.bank_name.trim() : null,
      bank_iban: payoutForm.method === "bank_transfer" ? payoutForm.bank_iban.trim() : null,
      status: "pending",
    });

    setSubmittingPayout(false);
    if (error) return toast.error(friendlyError(error));

    toast.success("Demande de retrait enregistrée ! Elle sera traitée sous 24h.");
    setPayoutModalOpen(false);
    setPayoutForm({ ...payoutForm, amount: "" });
    refreshAll();
    setTab("payouts");
  }

  // Annuler une demande de retrait en attente
  async function cancelPayout(id: string) {
    if (!confirm("Voulez-vous vraiment annuler cette demande de retrait ?")) return;
    const { error } = await db.from("payout_requests").delete().eq("id", id).eq("status", "pending");
    if (error) return toast.error(friendlyError(error));
    toast.success("Demande de retrait annulée.");
    refreshAll();
  }

  // Export CSV du grand livre
  function exportCsv() {
    const head = "date;type;libelle;moyen;reference;montant;devise;rapproche";
    const body = rows.map((e) =>
      [
        e.occurred_at.slice(0, 10),
        KINDS[e.kind]?.[0] ?? e.kind,
        e.label,
        METHODS[e.method ?? ""] ?? e.method ?? "",
        e.reference ?? "",
        (Number(e.amount) * (KINDS[e.kind]?.[1] ?? 1)).toString(),
        e.currency,
        e.reconciled ? "oui" : "non",
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(";")
    );
    const url = URL.createObjectURL(new Blob(["\ufeff" + [head, ...body].join("\n")], { type: "text/csv;charset=utf-8;" }));
    Object.assign(document.createElement("a"), {
      href: url,
      download: `releve-finance-${tenant.slug}-${new Date().toISOString().slice(0, 10)}.csv`,
    }).click();
  }

  // Export PDF vectoriel du grand livre
  function exportPdf() {
    const headers = ["Date", "Type", "Libellé", "Moyen", "Référence", "Montant", "Rapprochement"];
    const tableRows = rows.map((e) => [
      e.occurred_at.slice(0, 10),
      KINDS[e.kind]?.[0] ?? e.kind,
      e.label,
      METHODS[e.method ?? ""] ?? e.method ?? "—",
      e.reference ?? "—",
      formatMoney(Number(e.amount) * (KINDS[e.kind]?.[1] ?? 1), tenant.currency),
      e.reconciled ? "Rapproché" : "Non rapproché",
    ]);

    exportTableToPdf({
      title: "Relevé Financier & Grand Livre",
      subtitle: `Solde actuel : ${formatMoney(balance, tenant.currency)} · Période : ${period} jours`,
      headers,
      rows: tableRows,
      tenantName: tenant.name,
      currency: tenant.currency,
      summaryText: `Total entrées : ${formatMoney(totalIn, tenant.currency)} | Total sorties : ${formatMoney(totalOut, tenant.currency)} | Solde net : ${formatMoney(balance, tenant.currency)}`,
    });
  }


  return (
    <>
      <PageHeader
        title="Finance & Portefeuille"
        desc="Gérez vos encaissements en ligne, votre solde disponible et vos demandes de reversement vers votre Mobile Money ou compte bancaire."
        actions={
          <Button
            onClick={() => setPayoutModalOpen(true)}
            className="rounded-xl bg-site text-on-site shadow-soft font-semibold text-xs sm:text-sm"
          >
            <Send className="mr-2 h-4 w-4" />
            Demander un retrait
          </Button>
        }
      />

      {/* Cartes d'indicateurs financiers */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Carte Solde Disponible */}
        <div className="relative overflow-hidden rounded-2xl bg-foreground p-5 sm:p-6 text-background shadow-deep">
          <div className="absolute -right-8 -top-8 h-32 w-32 rounded-full bg-site opacity-40 blur-2xl" />
          <div className="flex items-center justify-between">
            <Wallet className="h-5 w-5 opacity-80" />
            <span className="rounded-full bg-background/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider">
              Disponible
            </span>
          </div>
          <p className="mt-4 text-xs uppercase tracking-wider opacity-70">Solde disponible au retrait</p>
          <p className="mt-1 text-2xl sm:text-3xl font-bold tabular-nums tracking-tight">{money(availableBalance)}</p>
          <p className="mt-2 text-[11px] opacity-75">
            Solde total : <span className="tabular-nums font-semibold">{money(totalLedger)}</span>
          </p>
        </div>

        {/* Retraits en attente */}
        <div className="rounded-2xl border bg-card p-5 sm:p-6">
          <div className="flex items-center justify-between text-muted-foreground">
            <Clock className="h-5 w-5 text-amber-500" />
            <span className="text-[10px] uppercase tracking-wider">En cours</span>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">En cours de traitement</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">{money(pendingPayoutsTotal)}</p>
          <p className="mt-2 text-[11px] text-muted-foreground">
            {(payoutRequests ?? []).filter((p) => p.status === "pending" || p.status === "processing").length} demande(s)
          </p>
        </div>

        {/* Total déjà viré */}
        <div className="rounded-2xl border bg-card p-5 sm:p-6">
          <div className="flex items-center justify-between text-muted-foreground">
            <CheckCircle2 className="h-5 w-5 text-emerald-500" />
            <span className="text-[10px] uppercase tracking-wider">Effectués</span>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">Total retiré / viré</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">{money(completedPayoutsTotal)}</p>
          <p className="mt-2 text-[11px] text-muted-foreground">Reversements finalisés</p>
        </div>

        {/* Recettes période */}
        <div className="rounded-2xl border bg-card p-5 sm:p-6">
          <div className="flex items-center justify-between text-muted-foreground">
            <ArrowDownLeft className="h-5 w-5 text-site" />
            <span className="text-[10px] uppercase tracking-wider">{period} derniers jours</span>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">Entrées nettes</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">{money(incomePeriod)}</p>
          <p className="mt-2 text-[11px] text-muted-foreground">Sorties : {money(outPeriod)}</p>
        </div>
      </div>

      {/* Barre d'onglets responsive */}
      <div className="mt-8 flex border-b">
        <button
          onClick={() => setTab("payouts")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs sm:text-sm font-semibold transition ${
            tab === "payouts"
              ? "border-site text-site"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <Send className="h-4 w-4" />
          Demandes de retraits (Payouts)
          {(payoutRequests ?? []).length > 0 && (
            <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold">
              {(payoutRequests ?? []).length}
            </span>
          )}
        </button>

        <button
          onClick={() => setTab("ledger")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs sm:text-sm font-semibold transition ${
            tab === "ledger"
              ? "border-site text-site"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <Wallet className="h-4 w-4" />
          Grand Livre & Relevé
        </button>

        <button
          onClick={() => setTab("new_entry")}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs sm:text-sm font-semibold transition ${
            tab === "new_entry"
              ? "border-site text-site"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <Plus className="h-4 w-4" />
          Saisie manuelle
        </button>
      </div>

      {/* SECTION 1 : DEMANDES DE RETRAIT (PAYOUTS) */}
      {tab === "payouts" && (
        <section className="mt-6 rounded-2xl border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4 sm:p-5">
            <div>
              <p className="font-semibold text-foreground text-sm sm:text-base">Historique des demandes de versement</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Suivez en temps réel l'acheminement de vos fonds vers votre compte Mobile Money ou bancaire.
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={refreshAll} className="text-xs">
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              Actualiser
            </Button>
          </div>

          <div className="divide-y overflow-x-auto">
            {(payoutRequests ?? []).map((p) => {
              const statusCfg = STATUS_BADGES[p.status] ?? STATUS_BADGES.pending;
              const StatusIcon = statusCfg.icon;

              return (
                <div key={p.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-5 text-sm">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-muted/60 text-foreground">
                      {p.method === "mobile_money" ? <Smartphone className="h-5 w-5 text-pink" /> : <Building2 className="h-5 w-5 text-blue-600" />}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-foreground text-base tabular-nums">{money(Number(p.amount))}</span>
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusCfg.color}`}>
                          <StatusIcon className="h-3 w-3" />
                          {statusText(p.status, tenant.locale)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {p.method === "mobile_money" ? (
                          <>
                            {p.recipient_operator ?? "Mobile Money"} · <span className="font-medium text-foreground">{p.recipient_phone}</span> ({p.recipient_name})
                          </>
                        ) : (
                          <>
                            {p.bank_name ?? "Banque"} · <span className="font-mono text-foreground">{p.bank_iban}</span> ({p.recipient_name})
                          </>
                        )}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Demandé le {new Date(p.created_at).toLocaleDateString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                        {p.reference && ` · Réf : ${p.reference}`}
                      </p>
                      {p.rejection_reason && (
                        <p className="mt-1 text-xs text-red-600 font-medium">Motif du rejet : {p.rejection_reason}</p>
                      )}
                    </div>
                  </div>

                  {p.status === "pending" && (
                    <div className="flex items-center self-end sm:self-center">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => cancelPayout(p.id)}
                        className="text-xs text-muted-foreground hover:text-destructive"
                      >
                        Annuler la demande
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}

            {(payoutRequests ?? []).length === 0 && (
              <div className="p-8 text-center text-sm text-muted-foreground">
                <Send className="mx-auto h-8 w-8 opacity-30 stroke-1" />
                <p className="mt-2 font-medium">Aucune demande de retrait pour le moment</p>
                <p className="text-xs mt-1">
                  Dès que vous cumulez des gains en ligne, vous pouvez demander un virement vers votre compte.
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* SECTION 2 : GRAND LIVRE & RELEVÉ */}
      {tab === "ledger" && (
        <section className="mt-6 rounded-2xl border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4 sm:p-5">
            <div>
              <p className="font-semibold text-foreground text-sm sm:text-base">Grand Livre Comptable</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Historique chronologique des encaissements en ligne, espèces et reversements.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {[7, 30, 90, 365].map((p) => (
                <Button
                  key={p}
                  size="sm"
                  variant={period === p ? "default" : "outline"}
                  onClick={() => setPeriod(p)}
                  className="text-xs h-8"
                >
                  {p} j
                </Button>
              ))}
              <Button size="sm" variant="outline" onClick={exportCsv} className="text-xs h-8">
                <Download className="mr-1.5 h-3.5 w-3.5" />
                CSV
              </Button>
              <Button size="sm" variant="outline" onClick={exportPdf} className="text-xs h-8">
                <FileText className="mr-1.5 h-3.5 w-3.5" />
                PDF
              </Button>
            </div>
          </div>

          <ul className="divide-y">
            {rows.map((e) => {
              const sign = KINDS[e.kind]?.[1] ?? 1;
              return (
                <li key={e.id} className="flex items-center gap-3 p-4 sm:p-5 text-sm hover:bg-muted/30 transition">
                  <button
                    onClick={async () => {
                      await db.from("ledger_entries").update({ reconciled: !e.reconciled }).eq("id", e.id);
                      refreshAll();
                    }}
                    aria-label={e.reconciled ? "Rapproché" : "Marquer comme rapproché"}
                    title="Cliquer pour pointer l'opération"
                  >
                    {e.reconciled ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    ) : (
                      <Circle className="h-5 w-5 text-muted-foreground/60" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-foreground">{e.label}</p>
                    <p className="truncate text-xs text-muted-foreground mt-0.5">
                      {new Date(e.occurred_at).toLocaleDateString("fr-FR")} · {KINDS[e.kind]?.[0] ?? e.kind} ·{" "}
                      {METHODS[e.method ?? ""] ?? e.method ?? "Autre"}
                      {e.reference ? ` · Réf : ${e.reference}` : ""}
                    </p>
                  </div>

                  <p className={`shrink-0 font-bold tabular-nums text-sm sm:text-base ${sign > 0 ? "text-emerald-600" : "text-foreground"}`}>
                    {sign > 0 ? "+" : "−"}
                    {money(Number(e.amount))}
                  </p>

                  <button
                    aria-label="Supprimer"
                    onClick={async () => {
                      if (!confirm("Supprimer cette écriture ?")) return;
                      await db.from("ledger_entries").delete().eq("id", e.id);
                      refreshAll();
                    }}
                    className="p-1 text-muted-foreground hover:text-destructive transition"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              );
            })}

            {rows.length === 0 && (
              <li className="p-8 text-center text-sm text-muted-foreground">
                Aucune opération comptable sur cette période de {period} jours.
              </li>
            )}
          </ul>
        </section>
      )}

      {/* SECTION 3 : SAISIE MANUELLE */}
      {tab === "new_entry" && (
        <form onSubmit={addEntry} className="mt-6 rounded-2xl border bg-card p-5 sm:p-6 space-y-4 max-w-2xl">
          <div>
            <p className="font-semibold text-foreground text-base">Enregistrer une opération manuelle</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Idéal pour enregistrer une vente en espèces au comptoir, un paiement fournisseur, ou un loyer.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Type d'opération *</Label>
              <select
                className="h-10 w-full rounded-md border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-site"
                value={f.kind}
                onChange={(e) => setF({ ...f, kind: e.target.value })}
              >
                {Object.entries(KINDS).map(([k, [label]]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Montant ({tenant.currency}) *</Label>
              <Input
                type="number"
                min={0}
                step="any"
                required
                placeholder="0"
                value={f.amount}
                onChange={(e) => setF({ ...f, amount: e.target.value })}
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs">Libellé / Description *</Label>
              <Input
                required
                placeholder="Ex. Vente en espèces au restaurant, Achat ingrédients, Facture électricité"
                value={f.label}
                onChange={(e) => setF({ ...f, label: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Moyen de règlement</Label>
              <select
                className="h-10 w-full rounded-md border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-site"
                value={f.method}
                onChange={(e) => setF({ ...f, method: e.target.value })}
              >
                {Object.entries(METHODS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Date de l'opération</Label>
              <Input
                type="date"
                value={f.occurred_at}
                onChange={(e) => setF({ ...f, occurred_at: e.target.value })}
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs">Référence de transaction (facultatif)</Label>
              <Input
                placeholder="N° de reçu, transaction MTN/Moov, facture..."
                value={f.reference}
                onChange={(e) => setF({ ...f, reference: e.target.value })}
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <Button type="submit" className="rounded-xl bg-site text-on-site font-semibold">
              Enregistrer l'opération
            </Button>
          </div>
        </form>
      )}

      {/* MODAL DE DEMANDE DE RETRAIT (PAYOUT) */}
      {payoutModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            className="fixed inset-0 bg-foreground/50 backdrop-blur-xs transition-opacity"
            onClick={() => setPayoutModalOpen(false)}
            aria-label="Fermer"
          />
          <div className="relative z-10 w-full max-w-lg rounded-3xl border bg-background p-5 sm:p-6 shadow-deep animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between border-b pb-4">
              <div className="flex items-center gap-2.5">
                <div className="grid h-10 w-10 place-items-center rounded-2xl bg-site/10 text-site">
                  <Send className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-bold text-foreground text-base sm:text-lg">Demande de versement</p>
                  <p className="text-xs text-muted-foreground">Reversement des fonds sur votre compte</p>
                </div>
              </div>
              <button
                onClick={() => setPayoutModalOpen(false)}
                className="grid h-8 w-8 place-items-center rounded-full border hover:bg-muted"
                aria-label="Fermer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={submitPayout} className="mt-4 space-y-4">
              {/* Encadré Solde disponible */}
              <div className="flex items-center justify-between rounded-2xl bg-muted/40 p-3 sm:p-4 border">
                <div>
                  <p className="text-xs text-muted-foreground">Solde retirable disponible :</p>
                  <p className="text-xl font-bold text-foreground tabular-nums">{money(availableBalance)}</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPayoutForm({ ...payoutForm, amount: String(Math.floor(availableBalance)) })}
                  disabled={availableBalance <= 0}
                  className="text-xs"
                >
                  Tout retirer
                </Button>
              </div>

              {/* Montant */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Montant à retirer ({tenant.currency}) *</Label>
                <Input
                  type="number"
                  min={1}
                  max={availableBalance}
                  required
                  placeholder={`Ex. 50000`}
                  value={payoutForm.amount}
                  onChange={(e) => setPayoutForm({ ...payoutForm, amount: e.target.value })}
                  className="text-base font-semibold"
                />
                <p className="text-[11px] text-muted-foreground">
                  Frais de virement ElooGo : 0 FCFA. Minimum : {money(1000)}.
                </p>
              </div>

              {/* Choix de la méthode de réception */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Mode de réception des fonds *</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPayoutForm({ ...payoutForm, method: "mobile_money" })}
                    className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                      payoutForm.method === "mobile_money"
                        ? "border-site bg-site/5 ring-2 ring-site font-semibold"
                        : "hover:bg-muted/50"
                    }`}
                  >
                    <Smartphone className="h-5 w-5 text-pink shrink-0" />
                    <div>
                      <p className="text-xs font-semibold leading-tight">Mobile Money</p>
                      <p className="text-[10px] text-muted-foreground">MTN, Moov, Wave...</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPayoutForm({ ...payoutForm, method: "bank_transfer" })}
                    className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                      payoutForm.method === "bank_transfer"
                        ? "border-site bg-site/5 ring-2 ring-site font-semibold"
                        : "hover:bg-muted/50"
                    }`}
                  >
                    <Building2 className="h-5 w-5 text-blue-600 shrink-0" />
                    <div>
                      <p className="text-xs font-semibold leading-tight">Virement Bancaire</p>
                      <p className="text-[10px] text-muted-foreground">Compte bancaire / RIB</p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Coordonnées Mobile Money */}
              {payoutForm.method === "mobile_money" && (
                <div className="space-y-3 rounded-2xl border bg-muted/20 p-3 sm:p-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Opérateur Mobile Money</Label>
                      <select
                        className="h-10 w-full rounded-md border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-site"
                        value={payoutForm.operator}
                        onChange={(e) => setPayoutForm({ ...payoutForm, operator: e.target.value })}
                      >
                        <option value="MTN Bénin">MTN Bénin</option>
                        <option value="Moov Bénin">Moov Bénin</option>
                        <option value="Celtiis Bénin">Celtiis Bénin</option>
                        <option value="Wave">Wave</option>
                        <option value="Orange Money">Orange Money</option>
                        <option value="Autre">Autre</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs">Numéro de téléphone *</Label>
                      <Input
                        required
                        type="tel"
                        placeholder="Ex. +229 97 00 00 00"
                        value={payoutForm.phone}
                        onChange={(e) => setPayoutForm({ ...payoutForm, phone: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Nom exact du titulaire du compte *</Label>
                    <Input
                      required
                      placeholder="Nom et prénoms tels qu'enregistrés sur la carte SIM"
                      value={payoutForm.recipient_name}
                      onChange={(e) => setPayoutForm({ ...payoutForm, recipient_name: e.target.value })}
                    />
                  </div>
                </div>
              )}

              {/* Coordonnées Virement Bancaire */}
              {payoutForm.method === "bank_transfer" && (
                <div className="space-y-3 rounded-2xl border bg-muted/20 p-3 sm:p-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Nom de la banque</Label>
                    <Input
                      placeholder="Ex. BOA, Ecobank, UBA, Société Générale"
                      value={payoutForm.bank_name}
                      onChange={(e) => setPayoutForm({ ...payoutForm, bank_name: e.target.value })}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">IBAN / Numéro de compte bancaire *</Label>
                    <Input
                      required
                      placeholder="Ex. BJ061 01001 001234567890 12"
                      value={payoutForm.bank_iban}
                      onChange={(e) => setPayoutForm({ ...payoutForm, bank_iban: e.target.value })}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Nom complet de l'entreprise ou du titulaire *</Label>
                    <Input
                      required
                      placeholder="Nom du titulaire du compte bancaire"
                      value={payoutForm.recipient_name}
                      onChange={(e) => setPayoutForm({ ...payoutForm, recipient_name: e.target.value })}
                    />
                  </div>
                </div>
              )}

              {/* Bouton d'action */}
              <div className="pt-2">
                <Button
                  type="submit"
                  disabled={submittingPayout || availableBalance <= 0}
                  className="w-full h-11 rounded-xl bg-site text-on-site font-semibold shadow-soft"
                >
                  {submittingPayout ? (
                    "Envoi de la demande en cours..."
                  ) : (
                    <>
                      <Send className="mr-2 h-4 w-4" />
                      Confirmer la demande de retrait
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

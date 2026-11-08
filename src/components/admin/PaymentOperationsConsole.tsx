import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { db } from "@/lib/db";

const adminDb = db as any;
const PROVIDER_ORDER_OPTIONS = [
  ["qospay", "kkiapay"],
  ["kkiapay", "qospay"],
  ["fedapay", "kkiapay", "qospay"],
  ["kkiapay", "fedapay", "qospay"],
  ["qospay", "fedapay", "kkiapay"],
  ["fedapay", "qospay", "kkiapay"],
];

function fmt(value: unknown) {
  if (value == null || value === "") return "—";
  return String(value);
}
function money(value: unknown, currency: unknown) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(amount) + " " + String(currency ?? "");
}
function csvCell(value: unknown) {
  const s = String(value ?? "");
  return '"' + s.replace(/"/g, '""') + '"';
}

export function PaymentOperationsConsole() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [transactionStatus, setTransactionStatus] = useState("all");
  const [transactionOwner, setTransactionOwner] = useState("all");

  const query = useQuery({
    queryKey: ["payment-operations-console"],
    queryFn: async () => {
      const [countries, methods, rules, fees, transactions, attempts, refunds, webhooks, accounts, settings, audit] = await Promise.all([
        adminDb.from("payment_countries").select("id,provider_id,merchant_country,payer_country,settlement_country,currency,coverage_status,enabled,source_url,checked_at").order("provider_id").order("merchant_country"),
        adminDb.from("provider_payment_methods").select("id,provider_id,country_code,method_id,currency,coverage_status,enabled,source_url,checked_at").order("provider_id").order("country_code"),
        adminDb.from("payment_routing_rules").select("id,merchant_country,payer_country,purpose,method_id,currency,provider_order,enabled,updated_at").order("merchant_country").order("purpose"),
        adminDb.from("payment_fees").select("id,provider_id,country_code,method_id,currency,provider_fee_fixed,provider_fee_rate,platform_fee_fixed,platform_fee_rate,fee_payer,effective_from,effective_to").order("effective_from", { ascending: false }),
        adminDb.from("payment_transactions").select("id,owner_type,tenant_id,purpose,provider_id,provider_reference,method_id,payer_country,merchant_country,settlement_country,currency,amount,provider_fee,platform_fee,status,created_at").order("created_at", { ascending: false }).limit(200),
        adminDb.from("payment_attempts").select("id,transaction_id,provider_id,provider_reference,status,started_at,finished_at").order("started_at", { ascending: false }).limit(200),
        adminDb.from("payment_refunds").select("id,transaction_id,provider_id,provider_reference,amount,currency,status,reason,created_at").order("created_at", { ascending: false }).limit(100),
        adminDb.from("payment_webhook_events").select("id,provider_id,event_type,signature_valid,processing_status,received_at,processed_at").order("received_at", { ascending: false }).limit(100),
        adminDb.from("merchant_payment_accounts").select("id,tenant_id,provider_id,account_status,created_at,updated_at").order("updated_at", { ascending: false }),
        adminDb.from("merchant_payment_settings").select("tenant_id,enabled,collection_mode,updated_at").order("updated_at", { ascending: false }),
        adminDb.from("payment_audit_logs").select("id,actor_id,action,entity_type,entity_id,created_at").order("created_at", { ascending: false }).limit(100),
      ]);
      for (const result of [countries, methods, rules, fees, transactions, attempts, refunds, webhooks, accounts, settings, audit]) {
        if (result.error) throw result.error;
      }
      return {
        countries: countries.data ?? [], methods: methods.data ?? [], rules: rules.data ?? [],
        fees: fees.data ?? [], transactions: transactions.data ?? [], attempts: attempts.data ?? [],
        refunds: refunds.data ?? [], webhooks: webhooks.data ?? [], accounts: accounts.data ?? [],
        settings: settings.data ?? [], audit: audit.data ?? [],
      };
    },
    staleTime: 15_000,
    refetchInterval: 30_000,
  });

  const data = query.data;
  const visibleTransactions = useMemo(() => (data?.transactions ?? []).filter((row: any) => {
    const matchesStatus = transactionStatus === "all" || row.status === transactionStatus;
    const matchesOwner = transactionOwner === "all" || row.owner_type === transactionOwner;
    const needle = search.trim().toLowerCase();
    const matchesSearch = !needle || [row.provider_reference, row.tenant_id, row.provider_id, row.purpose, row.merchant_country, row.payer_country]
      .some((value) => String(value ?? "").toLowerCase().includes(needle));
    return matchesStatus && matchesOwner && matchesSearch;
  }), [data?.transactions, transactionStatus, transactionOwner, search]);

  async function auditUpdate(table: string, idColumn: string, id: string, entityType: string, action: string, before: unknown, patch: Record<string, unknown>) {
    const { data: userData } = await (await import("@/integrations/supabase/client")).supabase.auth.getUser();
    const timestamp = new Date().toISOString();
    const timestampPatch = table === "payment_countries" || table === "provider_payment_methods"
      ? { checked_at: timestamp }
      : { updated_at: timestamp };
    const { error } = await adminDb.from(table).update({ ...patch, ...timestampPatch }).eq(idColumn, id);
    if (error) { toast.error("Modification refusée : " + error.message); return; }
    const audit = await adminDb.from("payment_audit_logs").insert({
      actor_id: userData.user?.id ?? null,
      action,
      entity_type: entityType,
      entity_id: id,
      old_value: before,
      new_value: patch,
    });
    if (audit.error) toast.warning("Modification enregistrée, mais le journal d'audit a échoué.");
    else toast.success("Configuration mise à jour.");
    await qc.invalidateQueries({ queryKey: ["payment-operations-console"] });
  }

  function exportTransactions() {
    const rows = visibleTransactions;
    const columns = ["id","owner_type","tenant_id","purpose","provider_id","provider_reference","method_id","payer_country","merchant_country","settlement_country","currency","amount","provider_fee","platform_fee","status","created_at"];
    const body = [columns.join(","), ...rows.map((row: any) => columns.map((key) => csvCell(row[key])).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob([body], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "eloogo-payment-transactions.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  if (query.isLoading) return <div className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground">Chargement du centre de contrôle des paiements…</div>;
  if (query.isError || !data) return <div className="rounded-2xl border border-destructive/30 p-5 text-sm text-destructive">Impossible de charger les données de paiement. Vérifie les politiques Superadmin et les migrations.</div>;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="font-semibold">Couverture internationale</h3><p className="mt-1 text-xs text-muted-foreground">Pays marchand, pays payeur, règlement et devise restent distincts. Une couverture non confirmée ne peut pas être activée.</p></div>
          <span className="rounded-full border px-2.5 py-1 text-xs">{data.countries.length} pays / routes catalogués</span>
        </div>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs">
          <thead><tr className="border-b text-muted-foreground"><th className="p-2">Prestataire</th><th className="p-2">Marchand</th><th className="p-2">Payeur</th><th className="p-2">Règlement</th><th className="p-2">Devise</th><th className="p-2">Couverture</th><th className="p-2">Activée</th></tr></thead>
          <tbody>{data.countries.map((row: any) => <tr key={row.id} className="border-b last:border-0">
            <td className="p-2 font-medium uppercase">{row.provider_id}</td><td className="p-2">{row.merchant_country}</td><td className="p-2">{row.payer_country}</td><td className="p-2">{fmt(row.settlement_country)}</td><td className="p-2">{row.currency}</td>
            <td className="p-2">{row.coverage_status}</td>
            <td className="p-2"><input aria-label={"Activer couverture " + row.provider_id + " " + row.merchant_country} type="checkbox" checked={row.enabled} disabled={row.coverage_status !== "merchant_confirmed"} onChange={(e) => void auditUpdate("payment_countries","id",row.id,"payment_country","payment.country.enabled", { enabled: row.enabled, coverage_status: row.coverage_status }, { enabled: e.target.checked })}/></td>
          </tr>)}</tbody>
        </table></div>
      </section>

      <section className="rounded-2xl border bg-card p-4 sm:p-5">
        <h3 className="font-semibold">Moyens de paiement par pays</h3><p className="mt-1 text-xs text-muted-foreground">Visa et Mastercard sont suivis séparément. Les méthodes documentées restent inactives jusqu’à confirmation du compte marchand.</p>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[680px] text-left text-xs">
          <thead><tr className="border-b text-muted-foreground"><th className="p-2">Prestataire</th><th className="p-2">Pays</th><th className="p-2">Moyen</th><th className="p-2">Devise</th><th className="p-2">Statut</th><th className="p-2">Actif</th></tr></thead>
          <tbody>{data.methods.map((row: any) => <tr key={row.id} className="border-b last:border-0">
            <td className="p-2 font-medium uppercase">{row.provider_id}</td><td className="p-2">{row.country_code}</td><td className="p-2">{row.method_id}</td><td className="p-2">{row.currency}</td><td className="p-2">{row.coverage_status}</td>
            <td className="p-2"><input aria-label={"Activer " + row.method_id + " " + row.country_code} type="checkbox" checked={row.enabled} disabled={row.coverage_status !== "merchant_confirmed"} onChange={(e) => void auditUpdate("provider_payment_methods","id",row.id,"provider_payment_method","payment.method.enabled", { enabled: row.enabled, coverage_status: row.coverage_status }, { enabled: e.target.checked })}/></td>
          </tr>)}</tbody>
        </table></div>
      </section>

      <section className="rounded-2xl border bg-card p-4 sm:p-5">
        <h3 className="font-semibold">Routage intelligent</h3><p className="mt-1 text-xs text-muted-foreground">Les règles sont indépendantes par pays, usage, méthode et devise. La règle Bénin conserve QOSPAY puis KKiaPay, sans FedaPay.</p>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs">
          <thead><tr className="border-b text-muted-foreground"><th className="p-2">Pays marchand</th><th className="p-2">Payeur</th><th className="p-2">Usage</th><th className="p-2">Moyen</th><th className="p-2">Devise</th><th className="p-2">Ordre</th><th className="p-2">Active</th></tr></thead>
          <tbody>{data.rules.map((row: any) => {
            const options = row.merchant_country === "BJ" ? PROVIDER_ORDER_OPTIONS.slice(0,2) : PROVIDER_ORDER_OPTIONS;
            return <tr key={row.id} className="border-b last:border-0">
              <td className="p-2">{row.merchant_country}</td><td className="p-2">{row.payer_country}</td><td className="p-2">{row.purpose}</td><td className="p-2">{fmt(row.method_id)}</td><td className="p-2">{fmt(row.currency)}</td>
              <td className="p-2"><select className="max-w-48 rounded-md border bg-background p-1" value={(row.provider_order ?? []).join(",")} onChange={(e) => void auditUpdate("payment_routing_rules","id",row.id,"payment_routing_rule","payment.routing.priority", { provider_order: row.provider_order }, { provider_order: e.target.value.split(",") })}>
                {options.map((order) => <option key={order.join(",")} value={order.join(",")}>{order.join(" → ")}</option>)}
              </select></td>
              <td className="p-2"><input aria-label="Activer règle de routage" type="checkbox" checked={row.enabled} onChange={(e) => void auditUpdate("payment_routing_rules","id",row.id,"payment_routing_rule","payment.routing.enabled", { enabled: row.enabled }, { enabled: e.target.checked })}/></td>
            </tr>;
          })}</tbody>
        </table></div>
      </section>

      <section className="rounded-2xl border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Frais et commissions</h3><p className="mt-1 text-xs text-muted-foreground">Les frais fournisseur et la commission ElooGo sont séparés. Aucun tarif n’est inventé lorsqu’il n’est pas confirmé.</p></div><span className="rounded-full border px-2.5 py-1 text-xs">{data.fees.length} barèmes</span></div>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs">
          <thead><tr className="border-b text-muted-foreground"><th className="p-2">Prestataire</th><th className="p-2">Pays / méthode</th><th className="p-2">Devise</th><th className="p-2">Frais prestataire</th><th className="p-2">Commission ElooGo</th><th className="p-2">Payeur des frais</th><th className="p-2">Validité</th></tr></thead>
          <tbody>{data.fees.map((row: any) => <tr key={row.id} className="border-b last:border-0"><td className="p-2 uppercase">{fmt(row.provider_id)}</td><td className="p-2">{fmt(row.country_code)} / {fmt(row.method_id)}</td><td className="p-2">{row.currency}</td><td className="p-2">{money(row.provider_fee_fixed,row.currency)} + {row.provider_fee_rate}%</td><td className="p-2">{money(row.platform_fee_fixed,row.currency)} + {row.platform_fee_rate}%</td><td className="p-2">{row.fee_payer}</td><td className="p-2">{new Date(row.effective_from).toLocaleDateString("fr-FR")} {row.effective_to ? "→ " + new Date(row.effective_to).toLocaleDateString("fr-FR") : "→ en cours"}</td></tr>)}</tbody>
        </table>{data.fees.length===0 && <p className="p-3 text-xs text-muted-foreground">Aucun barème contractuel enregistré. Les frais doivent être ajoutés après confirmation écrite du prestataire.</p>}</div>
      </section>

      <section className="rounded-2xl border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Transactions</h3><p className="mt-1 text-xs text-muted-foreground">Vue des transactions centralisées, avec séparation des revenus ElooGo et des encaissements marchands.</p></div><button type="button" onClick={exportTransactions} className="rounded-lg border px-3 py-2 text-xs font-medium">Exporter CSV</button></div>
        <div className="mt-3 grid gap-2 sm:grid-cols-3"><input className="h-9 rounded-md border bg-background px-3 text-sm" placeholder="Rechercher une référence, entreprise, pays…" value={search} onChange={(e)=>setSearch(e.target.value)}/><select className="h-9 rounded-md border bg-background px-3 text-sm" value={transactionStatus} onChange={(e)=>setTransactionStatus(e.target.value)}><option value="all">Tous les statuts</option>{["created","pending","succeeded","failed","cancelled","refunded","review_required"].map(x=><option key={x}>{x}</option>)}</select><select className="h-9 rounded-md border bg-background px-3 text-sm" value={transactionOwner} onChange={(e)=>setTransactionOwner(e.target.value)}><option value="all">Tous les propriétaires</option><option value="eloogo">ElooGo</option><option value="merchant">Marchands</option></select></div>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[920px] text-left text-xs">
          <thead><tr className="border-b text-muted-foreground"><th className="p-2">Date</th><th className="p-2">Propriétaire</th><th className="p-2">Usage</th><th className="p-2">Prestataire</th><th className="p-2">Pays payeur / marchand</th><th className="p-2">Méthode</th><th className="p-2">Montant</th><th className="p-2">Statut</th></tr></thead>
          <tbody>{visibleTransactions.map((row: any)=><tr key={row.id} className="border-b last:border-0"><td className="p-2">{new Date(row.created_at).toLocaleString("fr-FR")}</td><td className="p-2">{row.owner_type}</td><td className="p-2">{row.purpose}</td><td className="p-2 uppercase">{row.provider_id}</td><td className="p-2">{row.payer_country} / {row.merchant_country}</td><td className="p-2">{fmt(row.method_id)}</td><td className="p-2 font-medium">{money(row.amount,row.currency)}</td><td className="p-2">{row.status}</td></tr>)}</tbody>
        </table>{visibleTransactions.length===0 && <p className="p-3 text-xs text-muted-foreground">Aucune transaction centralisée ne correspond aux filtres.</p>}</div>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <div className="rounded-2xl border bg-card p-4 sm:p-5"><h3 className="font-semibold">Comptes marchands autorisés</h3><p className="mt-1 text-xs text-muted-foreground">Un compte ne peut être actif qu'après validation réelle auprès du prestataire.</p>
          <div className="mt-3 space-y-2">{data.accounts.map((row: any)=><div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs"><span>{row.tenant_id} · {row.provider_id}</span><span className="font-medium">{row.account_status}</span></div>)}
          {data.accounts.length===0 && <p className="text-xs text-muted-foreground">Aucun compte marchand actif ou en attente enregistré.</p>}</div>
          <h4 className="mb-2 mt-4 text-sm font-semibold">Paramètres de collecte</h4>
          <div className="space-y-2">{data.settings.map((row: any)=><div key={row.tenant_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs"><span>{row.tenant_id}</span><span>{row.collection_mode} · {row.enabled ? "Activé" : "Désactivé"}</span></div>)}
          {data.settings.length===0 && <p className="text-xs text-muted-foreground">Aucune entreprise n'est autorisée à utiliser les comptes de paiement de la plateforme.</p>}</div>
        </div>
        <div className="rounded-2xl border bg-card p-4 sm:p-5"><h3 className="font-semibold">Surveillance technique</h3><div className="mt-3 space-y-2 text-xs">
          <div className="flex justify-between rounded-lg border p-3"><span>Tentatives de paiement</span><strong>{data.attempts.length}</strong></div>
          <div className="flex justify-between rounded-lg border p-3"><span>Remboursements</span><strong>{data.refunds.length}</strong></div>
          <div className="flex justify-between rounded-lg border p-3"><span>Événements webhook</span><strong>{data.webhooks.length}</strong></div>
          <div className="flex justify-between rounded-lg border p-3"><span>Signatures invalides</span><strong>{data.webhooks.filter((x: any)=>!x.signature_valid).length}</strong></div>
          <div className="flex justify-between rounded-lg border p-3"><span>Journaux d'administration</span><strong>{data.audit.length}</strong></div>
        </div>
        <h4 className="mb-2 mt-4 text-sm font-semibold">Dernières actions</h4>
        <div className="space-y-2">{data.audit.slice(0,8).map((row: any)=><div key={row.id} className="rounded-lg border p-3 text-xs"><div className="flex flex-wrap justify-between gap-2"><strong>{row.action}</strong><span className="text-muted-foreground">{new Date(row.created_at).toLocaleString("fr-FR")}</span></div><p className="mt-1 text-muted-foreground">{row.entity_type} · {fmt(row.entity_id)}</p></div>)}
        {data.audit.length===0 && <p className="text-xs text-muted-foreground">Aucune action journalisée.</p>}</div></div>
      </section>
    </div>
  );
}

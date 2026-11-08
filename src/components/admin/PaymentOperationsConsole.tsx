import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { db } from "@/lib/db";

const adminDb = db as any;
const PROVIDER_ORDER_OPTIONS = [
  ["qospay", "fedapay", "kkiapay"],
  ["fedapay", "qospay", "kkiapay"],
  ["qospay", "kkiapay", "fedapay"],
  ["kkiapay", "qospay", "fedapay"],
  ["fedapay", "kkiapay", "qospay"],
  ["kkiapay", "fedapay", "qospay"],
];
const COUNTRY_OPTIONS: Array<[string, string]> = [
  ["BJ", "Bénin"], ["BF", "Burkina Faso"], ["CI", "Côte d’Ivoire"], ["GN", "Guinée"],
  ["ML", "Mali"], ["NE", "Niger"], ["SN", "Sénégal"], ["TG", "Togo"],
  ["CM", "Cameroun"], ["FR", "France"], ["DE", "Allemagne"], ["NL", "Pays-Bas"],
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
function providerLabel(value: unknown) {
  const labels: Record<string, string> = { fedapay: "FedaPay", qospay: "QosPay", kkiapay: "KKiaPay" };
  return labels[String(value ?? "").toLowerCase()] ?? "Prestataire";
}
function methodLabel(value: unknown) {
  const labels: Record<string, string> = {
    mtn_momo: "MTN Mobile Money", moov_money: "Moov Money", celtiis_cash: "Celtiis Cash",
    orange_money: "Orange Money", wave: "Wave", free_money: "Free Money", tmoney: "T-Money",
    visa: "Visa", mastercard: "Mastercard",
  };
  return labels[String(value ?? "").toLowerCase()] ?? fmt(value);
}
function purposeLabel(value: unknown) {
  const labels: Record<string, string> = {
    eloogo_subscription: "Abonnement ElooGo", eloogo_live_credits: "Crédits ElooGo Live",
    eloogo_domain: "Achat de domaine", merchant_order: "Commande entreprise", public_site: "Paiement sur site public",
  };
  return labels[String(value ?? "").toLowerCase()] ?? fmt(value);
}
function statusLabel(value: unknown) {
  const labels: Record<string, string> = {
    created: "Créé", pending: "En attente", succeeded: "Réussi", successful: "Réussi",
    failed: "Échoué", cancelled: "Annulé", canceled: "Annulé", refunded: "Remboursé",
    review_required: "À vérifier", active: "Actif", suspended: "Suspendu",
    pending_verification: "En vérification", merchant_confirmed: "Compte confirmé",
    documented: "Documenté", needs_confirmation: "À confirmer", unsupported: "Non pris en charge",
    processed: "Traité", received: "Reçu", processing: "En cours", not_processed: "Non traité",
    direct: "Compte marchand", platform_authorized: "Compte plateforme autorisé",
    merchant: "Marchand", customer: "Client", platform: "ElooGo",
  };
  return labels[String(value ?? "").toLowerCase()] ?? "À vérifier";
}
function countryLabel(value: unknown) {
  const labels: Record<string, string> = { BJ: "Bénin", BF: "Burkina Faso", CI: "Côte d’Ivoire", GN: "Guinée", ML: "Mali", NE: "Niger", SN: "Sénégal", TG: "Togo", FR: "France", DE: "Allemagne", US: "États-Unis", CM: "Cameroun" };
  const code = String(value ?? "").toUpperCase();
  return labels[code] ?? (code || "—");
}
function regionLabel(value: unknown) {
  const labels: Record<string, string> = { africa: "Afrique", europe: "Europe", north_america: "Amérique du Nord", world: "International" };
  return labels[String(value ?? "").toLowerCase()] ?? "Autre";
}
function capabilityLabel(value: unknown) {
  const labels: Record<string, string> = { merchant_eligibility: "Éligibilité marchand", payer_collection: "Encaissement payeur", settlement: "Règlement", card_acceptance: "Paiement par carte", mobile_money: "Mobile Money" };
  return labels[String(value ?? "").toLowerCase()] ?? "Couverture";
}
function auditLabel(value: unknown) {
  const action = String(value ?? "");
  if (action.includes("connection_failed")) return "Connexion prestataire à vérifier";
  if (action.includes("connection_verified")) return "Connexion prestataire vérifiée";
  if (action.includes("configuration.updated")) return "Configuration mise à jour";
  if (action.includes("country")) return "Couverture géographique mise à jour";
  if (action.includes("fee")) return "Barème de frais mis à jour";
  return "Action d’administration";
}

export function PaymentOperationsConsole() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [transactionStatus, setTransactionStatus] = useState("all");
  const [transactionOwner, setTransactionOwner] = useState("all");
  const [newAccountTenant, setNewAccountTenant] = useState("");
  const [newAccountProvider, setNewAccountProvider] = useState("qospay");
  const [newAccountRef, setNewAccountRef] = useState("");
  const [feeProvider, setFeeProvider] = useState("qospay");
  const [feeCountry, setFeeCountry] = useState("BJ");
  const [feeMethod, setFeeMethod] = useState("mtn_momo");
  const [feeCurrency, setFeeCurrency] = useState("XOF");
  const [providerFixed, setProviderFixed] = useState("0");
  const [providerRate, setProviderRate] = useState("0");
  const [platformFixed, setPlatformFixed] = useState("0");
  const [platformRate, setPlatformRate] = useState("0");
  const [feePayer, setFeePayer] = useState("merchant");
  const [countryProvider, setCountryProvider] = useState("qospay");
  const [merchantCountry, setMerchantCountry] = useState("BJ");
  const [payerCountry, setPayerCountry] = useState("BJ");
  const [settlementCountry, setSettlementCountry] = useState("BJ");
  const [countryCurrency, setCountryCurrency] = useState("XOF");
  const [countryCoverage, setCountryCoverage] = useState("needs_confirmation");
  const [countrySource, setCountrySource] = useState("");
  const [methodProvider, setMethodProvider] = useState("qospay");
  const [methodCountry, setMethodCountry] = useState("BJ");
  const [methodId, setMethodId] = useState("mtn_momo");
  const [methodCurrency, setMethodCurrency] = useState("XOF");
  const [methodCoverage, setMethodCoverage] = useState("needs_confirmation");
  const [methodSource, setMethodSource] = useState("");

  const query = useQuery({
    queryKey: ["payment-operations-console"],
    queryFn: async () => {
      const [countries, methods, rules, fees, transactions, attempts, refunds, webhooks, accounts, settings, audit, tenants, capabilities, catalog] = await Promise.all([
        adminDb.from("payment_countries").select("id,provider_id,merchant_country,payer_country,settlement_country,currency,coverage_status,merchant_eligibility_status,payer_eligibility_status,settlement_status,coverage_notes,enabled,source_url,checked_at").order("provider_id").order("merchant_country"),
        adminDb.from("provider_payment_methods").select("id,provider_id,country_code,method_id,currency,coverage_status,enabled,source_url,checked_at").order("provider_id").order("country_code"),
        adminDb.from("payment_routing_rules").select("id,merchant_country,payer_country,purpose,method_id,currency,provider_order,enabled,updated_at").order("merchant_country").order("purpose"),
        adminDb.from("payment_fees").select("id,provider_id,country_code,method_id,currency,provider_fee_fixed,provider_fee_rate,platform_fee_fixed,platform_fee_rate,fee_payer,effective_from,effective_to").order("effective_from", { ascending: false }),
        adminDb.from("payment_transactions").select("id,owner_type,tenant_id,purpose,provider_id,provider_reference,method_id,payer_country,merchant_country,settlement_country,currency,amount,provider_fee,platform_fee,status,created_at").order("created_at", { ascending: false }).limit(200),
        adminDb.from("payment_attempts").select("id,transaction_id,provider_id,provider_reference,status,started_at,finished_at").order("started_at", { ascending: false }).limit(200),
        adminDb.from("payment_refunds").select("id,transaction_id,provider_id,provider_reference,amount,currency,status,reason,created_at").order("created_at", { ascending: false }).limit(100),
        adminDb.from("payment_webhook_events").select("id,provider_id,event_type,signature_valid,processing_status,received_at,processed_at").order("received_at", { ascending: false }).limit(100),
        adminDb.from("merchant_payment_accounts").select("id,tenant_id,provider_id,external_account_ref,account_status,created_at,updated_at").order("updated_at", { ascending: false }),
        adminDb.from("merchant_payment_settings").select("tenant_id,enabled,collection_mode,updated_at").order("updated_at", { ascending: false }),
        adminDb.from("payment_audit_logs").select("id,actor_id,action,entity_type,entity_id,created_at").order("created_at", { ascending: false }).limit(100),
        adminDb.from("tenants").select("id,name").order("name").limit(500),
        adminDb.from("payment_provider_country_capabilities").select("id,provider_id,country_code,capability_type,method_id,currency,coverage_status,enabled,source_url,notes,checked_at").order("provider_id").order("capability_type").limit(500),
        adminDb.from("payment_country_catalog").select("country_code,country_name,currency,region,active,source_url,checked_at").order("country_name"),
      ]);
      for (const result of [countries, methods, rules, fees, transactions, attempts, refunds, webhooks, accounts, settings, audit, tenants, capabilities, catalog]) {
        if (result.error) throw result.error;
      }
      return {
        countries: countries.data ?? [], methods: methods.data ?? [], rules: rules.data ?? [],
        fees: fees.data ?? [], transactions: transactions.data ?? [], attempts: attempts.data ?? [],
        refunds: refunds.data ?? [], webhooks: webhooks.data ?? [], accounts: accounts.data ?? [],
        settings: settings.data ?? [], audit: audit.data ?? [], tenants: tenants.data ?? [],
        capabilities: capabilities.data ?? [], catalog: catalog.data ?? [],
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
    const timestampPatch = table === "payment_countries" || table === "provider_payment_methods" || table === "payment_provider_country_capabilities"
      ? { checked_at: timestamp }
      : { updated_at: timestamp };
    const { error } = await adminDb.from(table).update({ ...patch, ...timestampPatch }).eq(idColumn, id);
    if (error) { toast.error("Impossible d'enregistrer cette modification. Vérifiez vos droits puis réessayez."); return; }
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

  async function createCountryCoverage() {
    if (countryCoverage === "merchant_confirmed" && !countrySource.trim()) {
      toast.error("Une source ou preuve d'autorisation est obligatoire pour confirmer une couverture."); return;
    }
    const payload = {
      provider_id: countryProvider, merchant_country: merchantCountry.toUpperCase(),
      payer_country: payerCountry.toUpperCase(), settlement_country: settlementCountry.toUpperCase() || null,
      currency: countryCurrency.toUpperCase(), coverage_status: countryCoverage,
      source_url: countrySource.trim() || null, checked_at: new Date().toISOString(), enabled: false,
    };
    const { error } = await adminDb.from("payment_countries").insert(payload);
    if (error) { toast.error("Impossible d'ajouter cette couverture pour le moment."); return; }
    const { data: userData } = await (await import("@/integrations/supabase/client")).supabase.auth.getUser();
    await adminDb.from("payment_audit_logs").insert({ actor_id: userData.user?.id ?? null, action: "payment.country.created", entity_type: "payment_country", entity_id: countryProvider + ":" + merchantCountry + ":" + payerCountry, old_value: null, new_value: payload });
    toast.success("Couverture ajoutée désactivée. Active-la uniquement après confirmation.");
    await qc.invalidateQueries({ queryKey: ["payment-operations-console"] });
  }

  async function createMethodCoverage() {
    if (methodCoverage === "merchant_confirmed" && !methodSource.trim()) {
      toast.error("Une source ou preuve d'autorisation est obligatoire pour confirmer ce moyen de paiement."); return;
    }
    const payload = {
      provider_id: methodProvider, country_code: methodCountry.toUpperCase(),
      method_id: methodId.trim().toLowerCase(), currency: methodCurrency.toUpperCase(),
      coverage_status: methodCoverage, source_url: methodSource.trim() || null,
      checked_at: new Date().toISOString(), enabled: false,
    };
    const { error } = await adminDb.from("provider_payment_methods").insert(payload);
    if (error) { toast.error("Impossible d'ajouter ce moyen de paiement pour le moment."); return; }
    const { data: userData } = await (await import("@/integrations/supabase/client")).supabase.auth.getUser();
    await adminDb.from("payment_audit_logs").insert({ actor_id: userData.user?.id ?? null, action: "payment.method.created", entity_type: "provider_payment_method", entity_id: methodProvider + ":" + methodCountry + ":" + methodId, old_value: null, new_value: payload });
    toast.success("Moyen de paiement ajouté désactivé. Active-le uniquement après confirmation.");
    await qc.invalidateQueries({ queryKey: ["payment-operations-console"] });
  }

  async function createMerchantAccount() {
    if (!newAccountTenant) { toast.error("Choisis une entreprise."); return; }
    const { data: userData } = await (await import("@/integrations/supabase/client")).supabase.auth.getUser();
    const { error } = await adminDb.from("merchant_payment_accounts").insert({
      tenant_id: newAccountTenant,
      provider_id: newAccountProvider,
      external_account_ref: newAccountRef.trim() || null,
      account_status: "pending_verification",
      metadata: {},
    });
    if (error) { toast.error("Impossible d'enregistrer le compte marchand pour le moment."); return; }
    const { data: existingSettings } = await adminDb.from("merchant_payment_settings").select("tenant_id").eq("tenant_id", newAccountTenant).maybeSingle();
    if (!existingSettings) {
      const { error: settingsError } = await adminDb.from("merchant_payment_settings").insert({
        tenant_id: newAccountTenant, enabled: false, collection_mode: "direct", settings: {},
      });
      if (settingsError) toast.warning("Compte enregistré, mais les paramètres de collecte restent à créer.");
    }
    await adminDb.from("payment_audit_logs").insert({
      actor_id: userData.user?.id ?? null, action: "payment.merchant_account.created",
      entity_type: "merchant_payment_account", entity_id: newAccountTenant + ":" + newAccountProvider,
      old_value: null, new_value: { provider_id: newAccountProvider, account_status: "pending_verification" },
    });
    setNewAccountRef("");
    toast.success("Compte enregistré en attente de vérification. Aucun encaissement n'est activé.");
    await qc.invalidateQueries({ queryKey: ["payment-operations-console"] });
  }

  async function createFeeSchedule() {
    const values = [providerFixed, providerRate, platformFixed, platformRate].map(Number);
    if (values.some((value) => !Number.isFinite(value) || value < 0) || !feeCurrency.trim()) {
      toast.error("Vérifie les montants, taux et la devise du barème."); return;
    }
    const { data: userData } = await (await import("@/integrations/supabase/client")).supabase.auth.getUser();
    const payload = {
      provider_id: feeProvider, country_code: feeCountry.toUpperCase(), method_id: feeMethod,
      currency: feeCurrency.toUpperCase(), provider_fee_fixed: values[0], provider_fee_rate: values[1],
      platform_fee_fixed: values[2], platform_fee_rate: values[3], fee_payer: feePayer,
      effective_from: new Date().toISOString(), effective_to: null,
    };
    const { error } = await adminDb.from("payment_fees").insert(payload);
    if (error) { toast.error("Impossible d'enregistrer ce barème pour le moment."); return; }
    await adminDb.from("payment_audit_logs").insert({
      actor_id: userData.user?.id ?? null, action: "payment.fee_schedule.created",
      entity_type: "payment_fee", entity_id: feeProvider + ":" + feeCountry + ":" + feeMethod,
      old_value: null, new_value: payload,
    });
    toast.success("Barème enregistré. Vérifie qu'il correspond au contrat du prestataire.");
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
  if (query.isError || !data) return <div className="rounded-2xl border border-destructive/30 p-5 text-sm text-destructive">Impossible de charger les informations de paiement. Actualisez la page ou réessayez plus tard.</div>;

  return (
    <div className="w-full min-w-0 space-y-5 overflow-hidden">
      <section className="rounded-2xl border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="font-semibold">Couverture internationale</h3><p className="mt-1 text-xs text-muted-foreground">Consultez les pays couverts, les moyens disponibles et les conditions de règlement de chaque prestataire.</p></div>
          <span className="rounded-full border px-2.5 py-1 text-xs">{data.catalog.length} marchés · {data.capabilities.length} capacités documentées</span>
        </div>
        <div className="mt-3 grid gap-2 rounded-xl border p-3 sm:grid-cols-2 lg:grid-cols-4">
          <select className="h-9 rounded-md border bg-background px-2 text-xs" value={feeProvider} onChange={(e)=>setFeeProvider(e.target.value)}><option value="fedapay">FedaPay</option><option value="kkiapay">KKiaPay</option><option value="qospay">QOSPAY</option></select>
          <select className="h-9 min-w-0 rounded-md border bg-background px-2 text-xs" value={feeCountry} onChange={(e)=>setFeeCountry(e.target.value)}>{COUNTRY_OPTIONS.map(([code,label])=><option key={code} value={code}>{label}</option>)}</select>
          <select className="h-9 min-w-0 rounded-md border bg-background px-2 text-xs" value={feeMethod} onChange={(e)=>setFeeMethod(e.target.value)}><option value="mtn_momo">MTN Mobile Money</option><option value="moov_money">Moov Money</option><option value="celtiis_cash">Celtiis Cash</option><option value="orange_money">Orange Money</option><option value="wave">Wave</option><option value="free_money">Free Money</option><option value="tmoney">T-Money</option><option value="visa">Visa</option><option value="mastercard">Mastercard</option></select>
          <input className="h-9 rounded-md border bg-background px-2 text-xs" placeholder="Devise" value={feeCurrency} onChange={(e)=>setFeeCurrency(e.target.value)}/>
          <input className="h-9 rounded-md border bg-background px-2 text-xs" type="number" min="0" step="0.01" placeholder="Frais fixes prestataire" value={providerFixed} onChange={(e)=>setProviderFixed(e.target.value)}/>
          <input className="h-9 rounded-md border bg-background px-2 text-xs" type="number" min="0" step="0.01" placeholder="Taux prestataire (%)" value={providerRate} onChange={(e)=>setProviderRate(e.target.value)}/>
          <input className="h-9 rounded-md border bg-background px-2 text-xs" type="number" min="0" step="0.01" placeholder="Frais fixes ElooGo" value={platformFixed} onChange={(e)=>setPlatformFixed(e.target.value)}/>
          <input className="h-9 rounded-md border bg-background px-2 text-xs" type="number" min="0" step="0.01" placeholder="Commission ElooGo (%)" value={platformRate} onChange={(e)=>setPlatformRate(e.target.value)}/>
          <select className="h-9 rounded-md border bg-background px-2 text-xs" value={feePayer} onChange={(e)=>setFeePayer(e.target.value)}><option value="merchant">Frais marchand</option><option value="customer">Frais client</option><option value="platform">Frais ElooGo</option></select>
          <button type="button" onClick={()=>void createFeeSchedule()} className="rounded-lg border px-3 py-2 text-xs font-medium">Ajouter le barème</button>
          <p className="text-[10px] text-muted-foreground sm:col-span-2 lg:col-span-4">Saisis uniquement les frais confirmés par contrat ou tableau de bord du prestataire. Les valeurs ne sont pas automatiquement appliquées aux paiements tant que le moteur central n'est pas relié à cette grille.</p>
        </div>
        <div className="mt-3 grid gap-2 rounded-xl border p-3 sm:grid-cols-2 lg:grid-cols-4">
          <select className="h-9 rounded-md border bg-background px-2 text-xs" value={countryProvider} onChange={(e)=>setCountryProvider(e.target.value)}><option value="fedapay">FedaPay</option><option value="kkiapay">KKiaPay</option><option value="qospay">QOSPAY</option></select>
          <select className="h-9 min-w-0 rounded-md border bg-background px-2 text-xs" value={merchantCountry} onChange={(e)=>setMerchantCountry(e.target.value)}>{COUNTRY_OPTIONS.map(([code,label])=><option key={code} value={code}>{label} · entreprise</option>)}</select>
          <select className="h-9 min-w-0 rounded-md border bg-background px-2 text-xs" value={payerCountry} onChange={(e)=>setPayerCountry(e.target.value)}>{COUNTRY_OPTIONS.map(([code,label])=><option key={code} value={code}>{label} · client</option>)}</select>
          <select className="h-9 min-w-0 rounded-md border bg-background px-2 text-xs" value={settlementCountry} onChange={(e)=>setSettlementCountry(e.target.value)}>{COUNTRY_OPTIONS.map(([code,label])=><option key={code} value={code}>{label} · versement</option>)}</select>
          <input className="h-9 rounded-md border bg-background px-2 text-xs" placeholder="Devise (ex. XOF)" value={countryCurrency} onChange={(e)=>setCountryCurrency(e.target.value)}/>
          <select className="h-9 rounded-md border bg-background px-2 text-xs" value={countryCoverage} onChange={(e)=>setCountryCoverage(e.target.value)}><option value="needs_confirmation">À confirmer</option><option value="documented">Documentée</option><option value="merchant_confirmed">Marchand confirmé</option><option value="unsupported">Non prise en charge</option></select>
          <input className="h-9 rounded-md border bg-background px-2 text-xs sm:col-span-2" placeholder="URL source / preuve contractuelle" value={countrySource} onChange={(e)=>setCountrySource(e.target.value)}/>
          <button type="button" onClick={()=>void createCountryCoverage()} className="rounded-lg border px-3 py-2 text-xs font-medium">Ajouter le pays (désactivé)</button>
        </div>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs">
          <thead><tr className="border-b text-muted-foreground"><th className="p-2">Prestataire</th><th className="p-2">Marchand</th><th className="p-2">Éligibilité marchand</th><th className="p-2">Payeur</th><th className="p-2">Éligibilité payeur</th><th className="p-2">Règlement</th><th className="p-2">Statut règlement</th><th className="p-2">Devise</th><th className="p-2">Couverture</th><th className="p-2">Activée</th></tr></thead>
          <tbody>{data.countries.map((row: any) => <tr key={row.id} className="border-b last:border-0">
            <td className="p-2 font-medium uppercase">{providerLabel(row.provider_id)}</td><td className="p-2">{countryLabel(row.merchant_country)}</td><td className="p-2">{statusLabel(row.merchant_eligibility_status)}</td><td className="p-2">{countryLabel(row.payer_country)}</td><td className="p-2">{statusLabel(row.payer_eligibility_status)}</td><td className="p-2">{countryLabel(row.settlement_country)}</td><td className="p-2">{statusLabel(row.settlement_status)}</td><td className="p-2">{row.currency}</td>
            <td className="p-2">{statusLabel(row.coverage_status)}</td>
            <td className="p-2"><input aria-label={"Activer couverture " + row.provider_id + " " + row.merchant_country} type="checkbox" checked={row.enabled} disabled={row.coverage_status !== "merchant_confirmed"} onChange={(e) => void auditUpdate("payment_countries","id",row.id,"payment_country","payment.country.enabled", { enabled: row.enabled, coverage_status: row.coverage_status }, { enabled: e.target.checked })}/></td>
          </tr>)}</tbody>
        </table></div>
      </section>

      <section className="rounded-2xl border bg-card p-4 sm:p-5">
        <h3 className="font-semibold">Pays et marchés disponibles</h3>
        <p className="mt-1 text-xs text-muted-foreground">Vue d’ensemble des marchés et des services pris en charge selon les informations disponibles auprès des prestataires.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Marchés référencés</p><strong className="text-xl">{data.catalog.length}</strong></div>
          <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Capacités documentées</p><strong className="text-xl">{data.capabilities.filter((x: any)=>x.coverage_status==="documented").length}</strong></div>
          <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">À confirmer</p><strong className="text-xl">{data.capabilities.filter((x: any)=>x.coverage_status==="needs_confirmation").length}</strong></div>
          <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Capacités activées</p><strong className="text-xl">{data.capabilities.filter((x: any)=>x.enabled).length}</strong></div>
        </div>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[520px] text-left text-xs">
          <thead><tr className="border-b text-muted-foreground"><th className="p-2">Pays</th><th className="p-2">Code</th><th className="p-2">Devise</th><th className="p-2">Région</th><th className="p-2">Référentiel</th></tr></thead>
          <tbody>{data.catalog.map((row: any)=><tr key={row.country_code} className="border-b last:border-0"><td className="p-2 font-medium">{row.country_name}</td><td className="p-2">{row.country_code}</td><td className="p-2">{row.currency}</td><td className="p-2">{regionLabel(row.region)}</td><td className="p-2">{row.active ? "Actif" : "Archivé"}</td></tr>)}</tbody>
        </table></div>
        <h4 className="mb-2 mt-4 text-sm font-semibold">Couverture par prestataire</h4>
        <p className="mb-2 text-xs text-muted-foreground">Chaque couverture est activée uniquement après confirmation du prestataire et validation du compte marchand.</p>
        <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-xs">
          <thead><tr className="border-b text-muted-foreground"><th className="p-2">Prestataire</th><th className="p-2">Dimension</th><th className="p-2">Pays</th><th className="p-2">Moyen</th><th className="p-2">Devise</th><th className="p-2">État de preuve</th><th className="p-2">Activée</th><th className="p-2">Source / remarque</th></tr></thead>
          <tbody>{data.capabilities.map((row: any)=><tr key={row.id} className="border-b last:border-0">
            <td className="p-2 font-medium uppercase">{providerLabel(row.provider_id)}</td><td className="p-2">{capabilityLabel(row.capability_type)}</td><td className="p-2">{countryLabel(row.country_code)}</td><td className="p-2">{methodLabel(row.method_id)}</td><td className="p-2">{fmt(row.currency)}</td><td className="p-2">{statusLabel(row.coverage_status)}</td>
            <td className="p-2"><input aria-label={"Activer capacité "+row.provider_id+" "+row.capability_type} type="checkbox" checked={row.enabled} disabled={row.coverage_status!=="merchant_confirmed"} onChange={(e)=>void auditUpdate("payment_provider_country_capabilities","id",row.id,"payment_provider_country_capability","payment.capability.enabled",{enabled:row.enabled,coverage_status:row.coverage_status},{enabled:e.target.checked})}/></td>
            <td className="max-w-[420px] p-2"><span className="block">{fmt(row.notes)}</span>{row.source_url && <a className="text-primary underline" href={row.source_url} target="_blank" rel="noreferrer">Source officielle</a>}</td>
          </tr>)}</tbody>
        </table></div>
      </section>

      <section className="rounded-2xl border bg-card p-4 sm:p-5">
        <h3 className="font-semibold">Moyens de paiement par pays</h3><p className="mt-1 text-xs text-muted-foreground">Visa et Mastercard sont suivis séparément. Les méthodes documentées restent inactives jusqu’à confirmation du compte marchand.</p>
        <div className="mt-3 grid gap-2 rounded-xl border p-3 sm:grid-cols-2 lg:grid-cols-4">
          <select className="h-9 rounded-md border bg-background px-2 text-xs" value={methodProvider} onChange={(e)=>setMethodProvider(e.target.value)}><option value="fedapay">FedaPay</option><option value="kkiapay">KKiaPay</option><option value="qospay">QOSPAY</option></select>
          <select className="h-9 min-w-0 rounded-md border bg-background px-2 text-xs" value={methodCountry} onChange={(e)=>setMethodCountry(e.target.value)}>{COUNTRY_OPTIONS.map(([code,label])=><option key={code} value={code}>{label}</option>)}</select>
          <select className="h-9 min-w-0 rounded-md border bg-background px-2 text-xs" value={methodId} onChange={(e)=>setMethodId(e.target.value)}><option value="mtn_momo">MTN Mobile Money</option><option value="moov_money">Moov Money</option><option value="celtiis_cash">Celtiis Cash</option><option value="orange_money">Orange Money</option><option value="wave">Wave</option><option value="free_money">Free Money</option><option value="tmoney">T-Money</option><option value="visa">Visa</option><option value="mastercard">Mastercard</option></select>
          <input className="h-9 rounded-md border bg-background px-2 text-xs" placeholder="Devise (XOF)" value={methodCurrency} onChange={(e)=>setMethodCurrency(e.target.value)}/>
          <select className="h-9 rounded-md border bg-background px-2 text-xs" value={methodCoverage} onChange={(e)=>setMethodCoverage(e.target.value)}><option value="needs_confirmation">À confirmer</option><option value="documented">Documentée</option><option value="merchant_confirmed">Marchand confirmé</option><option value="unsupported">Non prise en charge</option></select>
          <input className="h-9 rounded-md border bg-background px-2 text-xs sm:col-span-2" placeholder="URL source / preuve contractuelle" value={methodSource} onChange={(e)=>setMethodSource(e.target.value)}/>
          <button type="button" onClick={()=>void createMethodCoverage()} className="rounded-lg border px-3 py-2 text-xs font-medium">Ajouter le moyen (désactivé)</button>
        </div>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[680px] text-left text-xs">
          <thead><tr className="border-b text-muted-foreground"><th className="p-2">Prestataire</th><th className="p-2">Pays</th><th className="p-2">Moyen</th><th className="p-2">Devise</th><th className="p-2">Statut</th><th className="p-2">Actif</th></tr></thead>
          <tbody>{data.methods.map((row: any) => <tr key={row.id} className="border-b last:border-0">
            <td className="p-2 font-medium uppercase">{providerLabel(row.provider_id)}</td><td className="p-2">{countryLabel(row.country_code)}</td><td className="p-2">{methodLabel(row.method_id)}</td><td className="p-2">{row.currency}</td><td className="p-2">{statusLabel(row.coverage_status)}</td>
            <td className="p-2"><input aria-label={"Activer " + row.method_id + " " + row.country_code} type="checkbox" checked={row.enabled} disabled={row.coverage_status !== "merchant_confirmed"} onChange={(e) => void auditUpdate("provider_payment_methods","id",row.id,"provider_payment_method","payment.method.enabled", { enabled: row.enabled, coverage_status: row.coverage_status }, { enabled: e.target.checked })}/></td>
          </tr>)}</tbody>
        </table></div>
      </section>

      <section className="rounded-2xl border bg-card p-4 sm:p-5">
        <h3 className="font-semibold">Routage intelligent</h3><p className="mt-1 text-xs text-muted-foreground">Les règles sont indépendantes par pays, usage, méthode et devise. Pour les achats ElooGo au Bénin, QosPay est prioritaire et FedaPay peut prendre le relais. Les paiements des entreprises restent soumis à la validation de leur couverture marchande.</p>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs">
          <thead><tr className="border-b text-muted-foreground"><th className="p-2">Pays marchand</th><th className="p-2">Payeur</th><th className="p-2">Usage</th><th className="p-2">Moyen</th><th className="p-2">Devise</th><th className="p-2">Ordre</th><th className="p-2">Active</th></tr></thead>
          <tbody>{data.rules.map((row: any) => {
            const options = PROVIDER_ORDER_OPTIONS;
            return <tr key={row.id} className="border-b last:border-0">
              <td className="p-2">{countryLabel(row.merchant_country)}</td><td className="p-2">{countryLabel(row.payer_country)}</td><td className="p-2">{purposeLabel(row.purpose)}</td><td className="p-2">{methodLabel(row.method_id)}</td><td className="p-2">{fmt(row.currency)}</td>
              <td className="p-2"><select className="max-w-48 rounded-md border bg-background p-1" value={(row.provider_order ?? []).join(",")} onChange={(e) => void auditUpdate("payment_routing_rules","id",row.id,"payment_routing_rule","payment.routing.priority", { provider_order: row.provider_order }, { provider_order: e.target.value.split(",") })}>
                {options.map((order) => <option key={order.join(",")} value={order.join(",")}>{order.map(providerLabel).join(" → ")}</option>)}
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
          <tbody>{data.fees.map((row: any) => <tr key={row.id} className="border-b last:border-0"><td className="p-2 uppercase">{providerLabel(row.provider_id)}</td><td className="p-2">{countryLabel(row.country_code)} / {methodLabel(row.method_id)}</td><td className="p-2">{row.currency}</td><td className="p-2">{money(row.provider_fee_fixed,row.currency)} + {row.provider_fee_rate}%</td><td className="p-2">{money(row.platform_fee_fixed,row.currency)} + {row.platform_fee_rate}%</td><td className="p-2">{statusLabel(row.fee_payer)}</td><td className="p-2">{new Date(row.effective_from).toLocaleDateString("fr-FR")} {row.effective_to ? "→ " + new Date(row.effective_to).toLocaleDateString("fr-FR") : "→ en cours"}</td></tr>)}</tbody>
        </table>{data.fees.length===0 && <p className="p-3 text-xs text-muted-foreground">Aucun barème contractuel enregistré. Les frais doivent être ajoutés après confirmation écrite du prestataire.</p>}</div>
      </section>

      <section className="rounded-2xl border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Transactions</h3><p className="mt-1 text-xs text-muted-foreground">Vue des transactions centralisées, avec séparation des revenus ElooGo et des encaissements marchands.</p></div><button type="button" onClick={exportTransactions} className="rounded-lg border px-3 py-2 text-xs font-medium">Exporter CSV</button></div>
        <div className="mt-3 grid gap-2 sm:grid-cols-3"><input className="h-9 rounded-md border bg-background px-3 text-sm" placeholder="Rechercher une référence, entreprise, pays…" value={search} onChange={(e)=>setSearch(e.target.value)}/><select className="h-9 rounded-md border bg-background px-3 text-sm" value={transactionStatus} onChange={(e)=>setTransactionStatus(e.target.value)}><option value="all">Tous les statuts</option>{["created","pending","succeeded","failed","cancelled","refunded","review_required"].map(x=><option key={x} value={x}>{statusLabel(x)}</option>)}</select><select className="h-9 rounded-md border bg-background px-3 text-sm" value={transactionOwner} onChange={(e)=>setTransactionOwner(e.target.value)}><option value="all">Tous les propriétaires</option><option value="eloogo">ElooGo</option><option value="merchant">Marchands</option></select></div>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[920px] text-left text-xs">
          <thead><tr className="border-b text-muted-foreground"><th className="p-2">Date</th><th className="p-2">Propriétaire</th><th className="p-2">Usage</th><th className="p-2">Prestataire</th><th className="p-2">Pays payeur / marchand</th><th className="p-2">Méthode</th><th className="p-2">Montant</th><th className="p-2">Statut</th></tr></thead>
          <tbody>{visibleTransactions.map((row: any)=><tr key={row.id} className="border-b last:border-0"><td className="p-2">{new Date(row.created_at).toLocaleString("fr-FR")}</td><td className="p-2">{statusLabel(row.owner_type)}</td><td className="p-2">{purposeLabel(row.purpose)}</td><td className="p-2">{providerLabel(row.provider_id)}</td><td className="p-2">{countryLabel(row.payer_country)} / {countryLabel(row.merchant_country)}</td><td className="p-2">{methodLabel(row.method_id)}</td><td className="p-2 font-medium">{money(row.amount,row.currency)}</td><td className="p-2">{statusLabel(row.status)}</td></tr>)}</tbody>
        </table>{visibleTransactions.length===0 && <p className="p-3 text-xs text-muted-foreground">Aucune transaction centralisée ne correspond aux filtres.</p>}</div>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <div className="rounded-2xl border bg-card p-4 sm:p-5"><h3 className="font-semibold">Comptes marchands autorisés</h3><p className="mt-1 text-xs text-muted-foreground">Un compte ne peut être actif qu'après validation réelle auprès du prestataire.</p>
          <div className="mt-3 space-y-2">{data.accounts.map((row: any)=><div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs"><span>{data.tenants.find((t: any)=>t.id===row.tenant_id)?.name ?? "Entreprise"} · {providerLabel(row.provider_id)}</span><select className="rounded-md border bg-background p-1" value={row.account_status} onChange={(e)=>void auditUpdate("merchant_payment_accounts","id",row.id,"merchant_payment_account","payment.merchant_account.status", {account_status:row.account_status}, {account_status:e.target.value})}><option value="pending_verification">En vérification</option><option value="active" disabled={!row.external_account_ref}>Actif / approuvé</option><option value="suspended">Suspendu</option></select></div>)}
          {data.accounts.length===0 && <p className="text-xs text-muted-foreground">Aucun compte marchand actif ou en attente enregistré.</p>}</div>
          <div className="mt-3 grid gap-2 rounded-xl border p-3">
            <p className="text-xs font-semibold">Enregistrer un compte marchand (en attente)</p>
            <select className="h-9 rounded-md border bg-background px-2 text-xs" value={newAccountTenant} onChange={(e)=>setNewAccountTenant(e.target.value)}><option value="">Choisir une entreprise</option>{data.tenants.map((t: any)=><option key={t.id} value={t.id}>{t.name}</option>)}</select>
            <select className="h-9 rounded-md border bg-background px-2 text-xs" value={newAccountProvider} onChange={(e)=>setNewAccountProvider(e.target.value)}><option value="qospay">QOSPAY</option><option value="kkiapay">KKiaPay</option><option value="fedapay">FedaPay</option></select>
            <input className="h-9 rounded-md border bg-background px-2 text-xs" placeholder="Référence marchande externe (si fournie)" value={newAccountRef} onChange={(e)=>setNewAccountRef(e.target.value)}/>
            <button type="button" onClick={()=>void createMerchantAccount()} className="rounded-lg border px-3 py-2 text-xs font-medium">Enregistrer en attente de vérification</button>
            <p className="text-[10px] text-muted-foreground">L'enregistrement ne vaut pas autorisation de collecte pour compte de tiers. Le statut actif ne doit être sélectionné qu'après confirmation écrite du prestataire.</p>
          </div>
          <h4 className="mb-2 mt-4 text-sm font-semibold">Paramètres de collecte</h4>
          <div className="space-y-2">{data.settings.map((row: any)=>{
            const approved = data.accounts.some((a: any)=>a.tenant_id===row.tenant_id && a.account_status==="active");
            return <div key={row.tenant_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs">
              <span>{data.tenants.find((t: any)=>t.id===row.tenant_id)?.name ?? "Entreprise"}</span>
              <div className="flex flex-wrap items-center gap-2">
                <select className="rounded-md border bg-background p-1" value={row.collection_mode} onChange={(e)=>void auditUpdate("merchant_payment_settings","tenant_id",row.tenant_id,"merchant_payment_settings","payment.merchant_collection_mode", {collection_mode:row.collection_mode}, {collection_mode:e.target.value})}><option value="direct">Compte marchand propre</option><option value="platform_authorized" disabled={!approved}>Compte plateforme autorisé</option></select>
                <input aria-label="Activer collecte marchande" type="checkbox" checked={row.enabled} disabled={!approved} onChange={(e)=>void auditUpdate("merchant_payment_settings","tenant_id",row.tenant_id,"merchant_payment_settings","payment.merchant_collection.enabled", {enabled:row.enabled}, {enabled:e.target.checked})}/>
              </div>
            </div>;
          })}
          {data.settings.length===0 && <p className="text-xs text-muted-foreground">Aucune entreprise n'est autorisée à utiliser les comptes de paiement de la plateforme.</p>}</div>
        </div>
        <div className="rounded-2xl border bg-card p-4 sm:p-5"><h3 className="font-semibold">Suivi des opérations</h3><div className="mt-3 space-y-2 text-xs">
          <div className="flex justify-between rounded-lg border p-3"><span>Paiements initiés</span><strong>{data.attempts.length}</strong></div>
          <div className="flex justify-between rounded-lg border p-3"><span>Remboursements</span><strong>{data.refunds.length}</strong></div>
          <div className="flex justify-between rounded-lg border p-3"><span>Notifications reçues</span><strong>{data.webhooks.length}</strong></div>
          <div className="flex justify-between rounded-lg border p-3"><span>Notifications à vérifier</span><strong>{data.webhooks.filter((x: any)=>!x.signature_valid).length}</strong></div>
          <div className="flex justify-between rounded-lg border p-3"><span>Actions récentes</span><strong>{data.audit.length}</strong></div>
        </div>
        <h4 className="mb-2 mt-4 text-sm font-semibold">Derniers paiements initiés</h4>
        <div className="space-y-2">{data.attempts.slice(0,6).map((row: any)=><div key={row.id} className="flex flex-wrap justify-between gap-2 rounded-lg border p-3 text-xs"><span>{providerLabel(row.provider_id)} · {fmt(row.provider_reference ?? "Référence indisponible")}</span><span>{statusLabel(row.status)} · {new Date(row.started_at).toLocaleString("fr-FR")}</span></div>)}{data.attempts.length===0 && <p className="text-xs text-muted-foreground">Aucune tentative centralisée enregistrée.</p>}</div>
        <h4 className="mb-2 mt-4 text-sm font-semibold">Remboursements</h4>
        <div className="space-y-2">{data.refunds.slice(0,5).map((row: any)=><div key={row.id} className="flex flex-wrap justify-between gap-2 rounded-lg border p-3 text-xs"><span>{providerLabel(row.provider_id)} · {fmt(row.provider_reference ?? "Référence indisponible")}</span><span>{money(row.amount,row.currency)} · {statusLabel(row.status)}</span></div>)}{data.refunds.length===0 && <p className="text-xs text-muted-foreground">Aucun remboursement enregistré.</p>}</div>
        <h4 className="mb-2 mt-4 text-sm font-semibold">Webhooks récents</h4>
        <div className="space-y-2">{data.webhooks.slice(0,5).map((row: any)=><div key={row.id} className="flex flex-wrap justify-between gap-2 rounded-lg border p-3 text-xs"><span>{providerLabel(row.provider_id)} · Notification de paiement</span><span>{row.signature_valid ? "Signature valide" : "Signature à vérifier"} · {statusLabel(row.processing_status)}</span></div>)}{data.webhooks.length===0 && <p className="text-xs text-muted-foreground">Aucun webhook centralisé enregistré.</p>}</div>
        <h4 className="mb-2 mt-4 text-sm font-semibold">Activité récente</h4>
        <div className="space-y-2">{data.audit.slice(0,8).map((row: any)=><div key={row.id} className="rounded-lg border p-3 text-xs"><div className="flex flex-wrap justify-between gap-2"><strong>{auditLabel(row.action)}</strong><span className="text-muted-foreground">{new Date(row.created_at).toLocaleString("fr-FR")}</span></div></div>)}
        {data.audit.length===0 && <p className="text-xs text-muted-foreground">Aucune action journalisée.</p>}</div></div>
      </section>
    </div>
  );
}

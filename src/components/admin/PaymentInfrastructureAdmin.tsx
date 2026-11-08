import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { confirmKkiapayMerchantAccount, verifyFedaPayConnection, verifyKkiapayConnection, verifyQosPayConnection } from "@/lib/payments.functions";
import { Switch } from "@/components/ui/switch";
import { ShieldCheck, AlertTriangle, CircleHelp, Settings2 } from "lucide-react";

type DbResult<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
type PaymentAdminDb = { from: (table: string) => { select: (columns: string) => { order: (column: string) => DbResult<ProviderRow[]> }; update: (values: Record<string, unknown>) => { eq: (column: string, value: string) => DbResult<never> }; insert: (values: Record<string, unknown>) => DbResult<never> } };
const paymentDb = db as unknown as PaymentAdminDb;

type ProviderRow = {
  id: "fedapay" | "kkiapay" | "qospay";
  enabled: boolean;
  environment: "test" | "live";
  account_status: "not_configured" | "pending_verification" | "active" | "suspended";
  maintenance: boolean;
  api_status: "not_checked" | "connected" | "error" | "not_configured" | "needs_live_credentials";
  webhook_url: string | null;
  last_checked_at: string | null;
  last_error: string | null;
};

type ProviderCardConfig = { id: ProviderRow["id"]; name: string; secrets: string[]; optionalSecrets?: string[]; description: string; note?: string };
const PROVIDERS: ProviderCardConfig[] = [
  { id:"fedapay", name:"FedaPay", secrets:["FEDAPAY_SECRET_KEY","FEDAPAY_WEBHOOK_SECRET","FEDAPAY_ENV"], description:"Mobile Money et cartes selon le compte marchand et les pays activés." },
  { id:"kkiapay", name:"KKiaPay", secrets:["KKIAPAY_PUBLIC_KEY","KKIAPAY_PRIVATE_KEY","KKIAPAY_SECRET","KKIAPAY_WEBHOOK_SECRET","KKIAPAY_ENV"], description:"Widget sécurisé, vérification serveur et webhooks signés." },
  { id:"qospay", name:"QosPay", secrets:["QOSPAY_CLIENT_KEY","QOSPAY_CLIENT_SECRET"], optionalSecrets:["QOSPAY_API_BASE_URL","QOSPAY_CHECKOUT_KEY"], description:"Merchant API : découverte des opérateurs, collecte Mobile Money et vérification serveur. QOSPAY_ENV=live est obligatoire pour autoriser une collecte.", note:"QOSPAY_CHECKOUT_KEY est uniquement destinée au Checkout hébergé. Elle n’est pas requise pour la Merchant API. Le Checkout hébergé n’est pas encore disponible pour ce compte ; les abonnements QosPay ne seront donc pas activés par cette clé seule." },
];

const statusLabel: Record<ProviderRow["account_status"], string> = {
  not_configured:"Non configuré", pending_verification:"Vérification requise", active:"Compte confirmé", suspended:"Compte suspendu",
};
const apiLabel: Record<ProviderRow["api_status"], string> = {
  not_checked:"Non vérifié", connected:"Connecté", error:"Erreur API", not_configured:"Identifiants absents", needs_live_credentials:"Identifiants live non confirmés",
};

export function PaymentInfrastructureAdmin() {
  const qc = useQueryClient();
  const verifyQosPay = useServerFn(verifyQosPayConnection);
  const verifyKkiapay = useServerFn(verifyKkiapayConnection);
  const confirmKkiapay = useServerFn(confirmKkiapayMerchantAccount);
  const verifyFedaPay = useServerFn(verifyFedaPayConnection);
  const [checkingQosPay, setCheckingQosPay] = useState(false);
  const [checkingKkiapay, setCheckingKkiapay] = useState(false);
  const [confirmingKkiapay, setConfirmingKkiapay] = useState(false);
  const [checkingFedaPay, setCheckingFedaPay] = useState(false);

  async function checkFedaPay() {
    setCheckingFedaPay(true);
    try {
      const result = await verifyFedaPay({ data: {} });
      if (result.ok) toast.success("Connexion API FedaPay vérifiée : " + result.sampleCount + " transaction(s) d’échantillon. Le statut du compte marchand reste à confirmer séparément.");
      else toast.error("Connexion FedaPay non validée. Vérifiez les clés et l’environnement configuré.");
      await qc.invalidateQueries({ queryKey: ["payment-infrastructure-providers"] });
    } catch (error) {
      console.error("FedaPay connection check failed", error instanceof Error ? error.name : "unknown");
      toast.error("Impossible de vérifier la connexion FedaPay.");
    } finally {
      setCheckingFedaPay(false);
    }
  }

  async function checkKkiapay() {
    setCheckingKkiapay(true);
    try {
      const result = await verifyKkiapay({ data: {} });
      if (result.ok) toast.success("Connexion API KKiaPay vérifiée. Le compte marchand et l'activation production restent à confirmer séparément.");
      else toast.error("Connexion KKiaPay non validée. Vérifiez les clés et l'environnement.");
      await qc.invalidateQueries({ queryKey: ["payment-infrastructure-providers"] });
    } catch (error) {
      console.error("KKiaPay connection check failed", error instanceof Error ? error.name : "unknown");
      toast.error("Impossible de vérifier la connexion KKiaPay.");
      await qc.invalidateQueries({ queryKey: ["payment-infrastructure-providers"] });
    } finally {
      setCheckingKkiapay(false);
    }
  }

  async function confirmKkiapayAccount() {
    setConfirmingKkiapay(true);
    try {
      await confirmKkiapay({ data: {} });
      toast.success("Compte marchand KKiaPay confirmé. L'activation du prestataire reste manuelle.");
      await qc.invalidateQueries({ queryKey: ["payment-infrastructure-providers"] });
    } catch (error) {
      console.error("KKiaPay merchant confirmation failed", error instanceof Error ? error.name : "unknown");
      toast.error("Impossible de confirmer le compte marchand KKiaPay.");
    } finally {
      setConfirmingKkiapay(false);
    }
  }

  async function checkQosPay() {
    setCheckingQosPay(true);
    try {
      const result = await verifyQosPay({ data: {} });
      if (result.ok && result.liveCollectionEnabled) toast.success("API QOSPAY connectée et environnement live confirmé. La couverture reste à activer séparément.");
      else if (result.ok) toast.warning("API QOSPAY accessible, mais les encaissements restent bloqués : configure QOSPAY_ENV=live uniquement avec des identifiants de production confirmés.");
      else toast.error("Connexion QosPay non validée. Vérifie les identifiants et l'activation API auprès de Qosic.");
      await qc.invalidateQueries({ queryKey: ["payment-infrastructure-providers"] });
    } catch (error) {
      console.error("QosPay connection check failed", error instanceof Error ? error.name : "unknown");
      toast.error("Impossible de vérifier la connexion QosPay.");
    } finally {
      setCheckingQosPay(false);
    }
  }
  const query = useQuery({
    queryKey:["payment-infrastructure-providers"],
    queryFn:async()=>{
      const {data,error}=await paymentDb.from("payment_providers").select("*").order("id");
      if(error) throw error;
      return (data??[]) as ProviderRow[];
    },
  });

  async function update(row:ProviderRow, patch:Partial<Pick<ProviderRow,"enabled"|"environment"|"maintenance">>) {
    const {data:userData}=await (await import("@/integrations/supabase/client")).supabase.auth.getUser();
    const environmentChanged = Boolean(patch.environment && patch.environment !== row.environment);
    const values = {
      ...patch,
      ...(environmentChanged ? { api_status: "not_checked", last_checked_at: null, last_error: null } : {}),
      updated_at: new Date().toISOString(),
    };
    const {error}=await db.from("payment_providers").update(values).eq("id",row.id);
    if(error){toast.error("Impossible d'enregistrer la configuration.");return;}
    const audit=await paymentDb.from("payment_audit_logs").insert({
      actor_id:userData.user?.id??null, action:"payment.provider.configuration.updated",
      entity_type:"payment_provider", entity_id:row.id, old_value:{enabled:row.enabled,environment:row.environment,maintenance:row.maintenance},
      new_value:{...patch},
    });
    if(audit.error) toast.warning("Configuration enregistrée, mais le journal d'audit n'a pas pu être écrit.");
    else toast.success("Configuration enregistrée.");
    await qc.invalidateQueries({queryKey:["payment-infrastructure-providers"]});
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border bg-card p-5">
        <div className="flex items-start gap-3">
          <Settings2 className="mt-1 h-5 w-5 shrink-0 text-primary"/>
          <div><h2 className="font-semibold">Infrastructure de paiement</h2>
            <p className="mt-1 text-sm text-muted-foreground">Centre de contrôle des prestataires. Les paiements restent fermés tant que les identifiants, le compte marchand et les routes ne sont pas vérifiés.</p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-muted/50 p-3"><p className="text-xs text-muted-foreground">Prestataires</p><p className="mt-1 text-xl font-semibold">3</p></div>
          <div className="rounded-xl bg-muted/50 p-3"><p className="text-xs text-muted-foreground">Activation production</p><p className="mt-1 text-sm font-semibold">Désactivée par défaut</p></div>
          <div className="rounded-xl bg-muted/50 p-3"><p className="text-xs text-muted-foreground">Données historiques</p><p className="mt-1 text-sm font-semibold">Conservées</p></div>
        </div>
      </div>

      {query.isLoading && <p className="text-sm text-muted-foreground">Chargement de la configuration…</p>}
      {query.isError && <div className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive">Impossible de lire les prestataires. Vérifie la migration Supabase et les droits Superadmin.</div>}
      <div className="grid gap-4 xl:grid-cols-3">
        {PROVIDERS.map((provider)=>{
          const row=query.data?.find((item)=>item.id===provider.id);
          return <section key={provider.id} className="min-w-0 rounded-2xl border bg-card p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3"><div><h3 className="text-lg font-semibold">{provider.name}</h3><p className="mt-1 min-h-10 text-xs text-muted-foreground">{provider.description}</p></div>
              <span className="rounded-full border px-2 py-1 text-[10px] font-medium">{row?statusLabel[row.account_status]:"Migration requise"}</span>
            </div>
            <div className="mt-4 space-y-3 border-t pt-4 text-sm">
              <div className="flex items-center justify-between gap-3"><span>Activation</span><Switch checked={Boolean(row?.enabled)} disabled={!row||row.account_status!=="active"||row.api_status!=="connected"} onCheckedChange={(v)=>row&&void update(row,{enabled:v})}/></div>
              <div className="flex items-center justify-between gap-3"><span>Maintenance</span><Switch checked={Boolean(row?.maintenance)} disabled={!row} onCheckedChange={(v)=>row&&void update(row,{maintenance:v})}/></div>
              <label className="flex items-center justify-between gap-3"><span>Environnement</span><select className="h-9 rounded-md border bg-background px-2 text-sm" value={row?.environment??"test"} disabled={!row} onChange={(e)=>row&&void update(row,{environment:e.target.value as "test"|"live"})}><option value="test">Test</option><option value="live">Production</option></select></label>
              <div className="flex items-center justify-between gap-3"><span>Connexion API</span><span className="text-xs text-muted-foreground">{row?apiLabel[row.api_status]:"Non vérifiée"}</span></div>
              <div className="flex items-center justify-between gap-3"><span>Compte marchand</span><span className="text-xs text-muted-foreground">{row?statusLabel[row.account_status]:"Non vérifié"}</span></div>
              {provider.id === "fedapay" && <button type="button" onClick={() => void checkFedaPay()} disabled={checkingFedaPay} className="w-full rounded-lg border px-3 py-2 text-xs font-medium transition hover:bg-muted disabled:opacity-50">{checkingFedaPay ? "Vérification API…" : "Tester la connexion API FedaPay"}</button>}
              {provider.id === "kkiapay" && <button type="button" onClick={() => void checkKkiapay()} disabled={checkingKkiapay} className="w-full rounded-lg border px-3 py-2 text-xs font-medium transition hover:bg-muted disabled:opacity-50">{checkingKkiapay ? "Vérification API…" : "Tester la connexion API KKiaPay"}</button>}
              {provider.id === "kkiapay" && row?.account_status === "pending_verification" && row.api_status === "connected" && <button type="button" onClick={() => void confirmKkiapayAccount()} disabled={confirmingKkiapay} className="w-full rounded-lg border border-success/30 px-3 py-2 text-xs font-medium transition hover:bg-success/5 disabled:opacity-50">{confirmingKkiapay ? "Confirmation…" : "Confirmer l'approbation du compte marchand"}</button>}
              {provider.id === "qospay" && <button type="button" onClick={() => void checkQosPay()} disabled={checkingQosPay} className="w-full rounded-lg border px-3 py-2 text-xs font-medium transition hover:bg-muted disabled:opacity-50">{checkingQosPay ? "Vérification de l'API…" : "Tester la connexion QosPay et synchroniser les opérateurs"}</button>}
              <div className="text-xs text-muted-foreground">Dernier contrôle : {row?.last_checked_at?new Date(row.last_checked_at).toLocaleString("fr-FR"):"Jamais"}</div>
              {row?.last_error&&<p className="break-words rounded-lg bg-destructive/5 p-2 text-xs text-destructive">{row.last_error}</p>}
            </div>
            {row?.webhook_url && <div className="mt-4 rounded-xl border border-dashed p-3"><p className="text-xs font-semibold">URL du webhook à enregistrer chez le prestataire</p><p className="mt-1 break-all font-mono text-[10px] text-muted-foreground">{row.webhook_url}</p></div>}
            <div className="mt-4 rounded-xl bg-muted/40 p-3"><p className="mb-2 text-xs font-semibold">Secrets Cloudflare requis</p><ul className="space-y-1">{provider.secrets.map((secret)=><li key={secret} className="break-all font-mono text-[10px] text-muted-foreground">{secret}</li>)}</ul>{provider.optionalSecrets?.length ? <><p className="mb-1 mt-3 text-[10px] font-semibold text-muted-foreground">Optionnels / selon le parcours</p><ul className="space-y-1">{provider.optionalSecrets.map((secret)=><li key={secret} className="break-all font-mono text-[10px] text-muted-foreground">{secret}</li>)}</ul></> : null}{provider.note ? <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-2 text-xs text-muted-foreground">{provider.note}</p> : null}</div>
          </section>;
        })}
      </div>

      <section className="rounded-2xl border bg-card p-5">
        <h3 className="font-semibold">Routage par pays</h3>
        <div className="mt-3 rounded-xl border p-3">
          <div className="flex items-center gap-2 font-medium"><ShieldCheck className="h-4 w-4 text-success"/>Bénin (BJ)</div>
          <p className="mt-1 text-sm text-muted-foreground">QosPay prioritaire, KKiaPay secondaire. FedaPay exclu par la règle par défaut.</p>
          <p className="mt-2 text-xs text-muted-foreground">Une route n'est utilisable que si le pays marchand, le pays payeur, la devise, le moyen de paiement et l'autorisation du compte marchand sont tous confirmés.</p>
        </div>
        <div className="mt-3 flex items-start gap-2 rounded-xl bg-amber-500/5 p-3 text-xs text-muted-foreground"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"/>Aucun autre pays ou opérateur n'est activé automatiquement. Les frais et plafonds restent à confirmer dans les contrats et tableaux de bord marchands.</div>
        <div className="mt-3 flex items-start gap-2 text-xs text-muted-foreground"><CircleHelp className="mt-0.5 h-4 w-4 shrink-0"/>Les clés secrètes ne sont jamais saisies ni affichées ici : elles doivent être ajoutées dans Cloudflare Pages, séparément pour Preview et Production.</div>
      </section>
    </div>
  );
}

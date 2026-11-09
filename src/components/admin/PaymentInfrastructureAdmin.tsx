import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { confirmKkiapayMerchantAccount, verifyFedaPayConnection, verifyKkiapayConnection, verifyQosPayConnection } from "@/lib/payments.functions";
import { Switch } from "@/components/ui/switch";
import { ShieldCheck, AlertTriangle, CircleHelp, Settings2 } from "lucide-react";
import { PaymentOperationsConsole } from "@/components/admin/PaymentOperationsConsole";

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
  { id:"qospay", name:"QosPay", secrets:["QOSPAY_CLIENT_KEY","QOSPAY_CLIENT_SECRET"], optionalSecrets:["QOSPAY_API_BASE_URL","QOSPAY_CHECKOUT_KEY"], description:"Paiements Mobile Money et confirmation sécurisée des transactions." },
];

const statusLabel: Record<ProviderRow["account_status"], string> = {
  not_configured:"Non configuré", pending_verification:"Vérification requise", active:"Compte confirmé", suspended:"Compte suspendu",
};
const apiLabel: Record<ProviderRow["api_status"], string> = {
  not_checked:"Non vérifié", connected:"Connecté", error:"Connexion à vérifier", not_configured:"Non configuré", needs_live_credentials:"Accès production à confirmer",
};

function providerErrorMessage(value: string | null, provider: ProviderRow["id"]): string | null {
  if (!value) return null;
  if (value.startsWith("fedapay_invalid_credentials")) return "Le prestataire refuse la clé de production. Vérifiez la clé secrète active et l'environnement du compte.";
  if (value.startsWith("fedapay_api_unavailable_http_400")) return "Le contrôle de connexion FedaPay a été rejeté (HTTP 400). Cela ne suffit pas à conclure que la clé API est invalide.";
  if (value.startsWith("fedapay_api_unavailable")) return "Le service FedaPay n'a pas répondu correctement. Réessayez le contrôle de connexion.";
  if (value === "QOSPAY_RATE_LIMITED_HTTP_429" || value.startsWith("QOSPAY_AUTH_HTTP_429") || value.startsWith("QOSPAY_API_HTTP_429")) return "QosPay a temporairement limité les requêtes (HTTP 429). Cela ne prouve pas que les identifiants sont invalides ; réessayez après un délai.";
  if (value.startsWith("QOSPAY_AUTH_")) return "QosPay a refusé l'authentification. Les accès API doivent être confirmés auprès de QOSIC.";
  if (value.startsWith("QOSPAY_API_") || value === "QOSPAY_API_CONNECTION_FAILED") return "La connexion QosPay n'a pas pu être vérifiée. Vérifiez les accès et l'activation du compte.";
  if (value === "QOSPAY_LIVE_CREDENTIALS_NOT_CONFIRMED") return "Les accès d'encaissement en production ne sont pas encore confirmés.";
  return provider === "fedapay" ? "La connexion FedaPay nécessite une vérification." : "La connexion du prestataire nécessite une vérification.";
}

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
      if (result.ok) toast.success("Connexion FedaPay vérifiée. Le compte marchand et les autorisations de collecte restent contrôlés séparément.");
      else toast.error("Connexion FedaPay non validée.", { description: result.error || "Vérifiez les clés et l’environnement configuré." });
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
      if (result.ok) toast.success("API QosPay connectée : " + result.operatorCount + " opérateur(s) détecté(s). La couverture reste désactivée jusqu’à confirmation de la collecte live.");
      else toast.error("Connexion QosPay non validée.", { description: result.error || "Vérifie les identifiants et l'activation API auprès de Qosic." });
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
    <div className="w-full min-w-0 space-y-5 overflow-hidden">
      <div className="rounded-2xl border bg-card p-5">
        <div className="flex items-start gap-3">
          <Settings2 className="mt-1 h-5 w-5 shrink-0 text-primary"/>
          <div><h2 className="font-semibold">Infrastructure de paiement</h2>
            <p className="mt-1 text-sm text-muted-foreground">Gérez les prestataires, leurs autorisations et la disponibilité des paiements ElooGo.</p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-muted/50 p-3"><p className="text-xs text-muted-foreground">Prestataires</p><p className="mt-1 text-xl font-semibold">3</p></div>
          <div className="rounded-xl bg-muted/50 p-3"><p className="text-xs text-muted-foreground">Disponibilité</p><p className="mt-1 text-sm font-semibold">Après validation du compte</p></div>
          <div className="rounded-xl bg-muted/50 p-3"><p className="text-xs text-muted-foreground">Données historiques</p><p className="mt-1 text-sm font-semibold">Conservées</p></div>
        </div>
      </div>

      {query.isLoading && <p className="text-sm text-muted-foreground">Chargement de la configuration…</p>}
      {query.isError && <div className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive">Impossible de charger la configuration des prestataires. Actualisez la page ou contactez l’assistance.</div>}
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
        {PROVIDERS.map((provider)=>{
          const row=query.data?.find((item)=>item.id===provider.id);
          return <section key={provider.id} className="min-w-0 rounded-2xl border bg-card p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3"><div><h3 className="text-lg font-semibold">{provider.name}</h3><p className="mt-1 min-h-10 text-xs text-muted-foreground">{provider.description}</p></div>
              <span className="rounded-full border px-2 py-1 text-[10px] font-medium">{row?statusLabel[row.account_status] :"Configuration indisponible"}</span>
            </div>
            <div className="mt-4 space-y-3 border-t pt-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2"><span>Activation</span><Switch checked={Boolean(row?.enabled)} disabled={!row||(!row.enabled&&row.account_status!=="active")} onCheckedChange={(v)=>row&&void update(row,{enabled:v})}/></div>
              <div className="flex flex-wrap items-center justify-between gap-2"><span>Maintenance</span><Switch checked={Boolean(row?.maintenance)} disabled={!row} onCheckedChange={(v)=>row&&void update(row,{maintenance:v})}/></div>
              <label className="flex flex-wrap items-center justify-between gap-2"><span>Environnement</span><select className="h-9 rounded-md border bg-background px-2 text-sm" value={row?.environment??"test"} disabled={!row} onChange={(e)=>row&&void update(row,{environment:e.target.value as "test"|"live"})}><option value="test">Test</option><option value="live">Production</option></select></label>
              <div className="flex flex-wrap items-center justify-between gap-2"><span>Connexion</span><span className="text-xs text-muted-foreground">{row?apiLabel[row.api_status]:"Non vérifiée"}</span></div>
              <div className="flex flex-wrap items-center justify-between gap-2"><span>Compte marchand</span><span className="text-xs text-muted-foreground">{row?statusLabel[row.account_status]:"Non vérifié"}</span></div>
              {provider.id === "fedapay" && <button type="button" onClick={() => void checkFedaPay()} disabled={checkingFedaPay} className="w-full rounded-lg border px-3 py-2 text-xs font-medium transition hover:bg-muted disabled:opacity-50">{checkingFedaPay ? "Vérification API…" : "Tester la connexion API FedaPay"}</button>}
              {provider.id === "kkiapay" && <button type="button" onClick={() => void checkKkiapay()} disabled={checkingKkiapay} className="w-full rounded-lg border px-3 py-2 text-xs font-medium transition hover:bg-muted disabled:opacity-50">{checkingKkiapay ? "Vérification API…" : "Tester la connexion API KKiaPay"}</button>}
              {provider.id === "kkiapay" && row?.account_status === "pending_verification" && row.api_status === "connected" && <button type="button" onClick={() => void confirmKkiapayAccount()} disabled={confirmingKkiapay} className="w-full rounded-lg border border-success/30 px-3 py-2 text-xs font-medium transition hover:bg-success/5 disabled:opacity-50">{confirmingKkiapay ? "Confirmation…" : "Confirmer l'approbation du compte marchand"}</button>}
              {provider.id === "qospay" && <button type="button" onClick={() => void checkQosPay()} disabled={checkingQosPay} className="w-full rounded-lg border px-3 py-2 text-xs font-medium transition hover:bg-muted disabled:opacity-50">{checkingQosPay ? "Vérification de l'API…" : "Tester la connexion API QosPay"}</button>}
              <div className="text-xs text-muted-foreground">Dernier contrôle : {row?.last_checked_at?new Date(row.last_checked_at).toLocaleString("fr-FR"):"Jamais"}</div>
              {row?.last_error&&<p className="break-words rounded-lg bg-destructive/5 p-2 text-xs text-destructive">{providerErrorMessage(row.last_error, provider.id)}</p>}
            </div>
            {row?.webhook_url && <div className="mt-4 rounded-xl border border-dashed p-3"><p className="text-xs font-semibold">Adresse de notification à enregistrer chez le prestataire</p><p className="mt-1 break-all font-mono text-[10px] text-muted-foreground">{row.webhook_url}</p></div>}
            <div className="mt-4 rounded-xl bg-muted/40 p-3 text-xs text-muted-foreground">Les identifiants de connexion sont conservés côté serveur et ne sont jamais affichés dans cet espace.</div>
          </section>;
        })}
      </div>

      <section className="rounded-2xl border bg-card p-5">
        <h3 className="font-semibold">Routage par pays</h3>
        <div className="mt-3 rounded-xl border p-3">
          <div className="flex items-center gap-2 font-medium"><ShieldCheck className="h-4 w-4 text-success"/>Bénin (BJ)</div>
          <p className="mt-1 text-sm text-muted-foreground">Pour les paiements au Bénin, QosPay est prioritaire et KKiaPay est le prestataire secondaire. FedaPay est exclu du routage béninois. Les entreprises conservent leurs deux modes : encaissement direct avec leurs paramètres actuels, ou encaissement via ElooGo suivi de demandes de payout.</p>
          <p className="mt-2 text-xs text-muted-foreground">Une route n'est utilisable que si le prestataire ElooGo est activé, que son compte global est opérationnel et que le pays, la devise et le moyen de paiement sont confirmés.</p>
        </div>
        <div className="mt-3 flex items-start gap-2 rounded-xl bg-amber-500/5 p-3 text-xs text-muted-foreground"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"/>Les autres pays et moyens de paiement sont activés progressivement après vérification de leur couverture réelle et des autorisations du compte ElooGo.</div>
        <div className="mt-3 flex items-start gap-2 text-xs text-muted-foreground"><CircleHelp className="mt-0.5 h-4 w-4 shrink-0"/>Les informations sensibles restent protégées et ne sont jamais exposées dans l'interface d'administration.</div>
      </section>

      <PaymentOperationsConsole />
    </div>
  );
}

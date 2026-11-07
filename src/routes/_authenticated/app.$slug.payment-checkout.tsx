import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { z } from "zod";
import { ArrowLeft, Check, CircleX, AlertCircle, RefreshCw, LockKeyhole, ShieldCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useTenant } from "@/modules/tenant-context";
import { Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { PaymentLogo } from "@/components/payments/PaymentNetworkLogos";
import { paymentsConfigured, createSubscriptionCheckout, createAltCheckout, getQosPayOperators, getQosPayPaymentStatus } from "@/lib/payments.functions";
import { quoteDomain, purchaseDomain } from "@/lib/domains.functions";
import { getLiveMessageWallet, createLiveMessageCheckout } from "@/lib/live-messages.functions";
import { usePlanPrices, formatPrice } from "@/lib/pricing";

const Search = z.object({
  type: z.enum(["subscription", "domain", "live"]),
  plan: z.enum(["pro", "business"]).optional(),
  cycle: z.enum(["monthly", "yearly"]).optional(),
  region: z.enum(["africa", "europe", "north_america", "world"]).optional(),
  domain: z.string().max(253).optional(),
  years: z.coerce.number().int().min(1).max(5).optional(),
  quantity: z.coerce.number().int().min(1).max(1000000).optional(),
  step: z.enum(["method", "provider", "review"]).optional(),
  method: z.enum(["mobile_money", "card", "paypal"]).optional(),
  provider: z.enum(["fedapay", "qospay", "stripe", "paypal"]).optional(),
  reference: z.string().max(100).optional(),
});

export const Route = createFileRoute("/_authenticated/app/$slug/payment-checkout")({
  validateSearch: Search,
  head: () => ({ meta: [{ title: "Paiement sécurisé — ElooGo" }, { name: "description", content: "Choisissez votre moyen et votre prestataire de paiement." }] }),
  component: UnifiedPaymentCheckout,
});

type Method = "mobile_money" | "card" | "paypal";
type Provider = "fedapay" | "qospay" | "stripe" | "paypal";

function UnifiedPaymentCheckout() {
  const { tenant, can } = useTenant();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const cfgFn = useServerFn(paymentsConfigured);
  const quoteFn = useServerFn(quoteDomain);
  const domainBuyFn = useServerFn(purchaseDomain);
  const subscriptionCardFn = useServerFn(createSubscriptionCheckout);
  const subscriptionAltFn = useServerFn(createAltCheckout);
  const liveWalletFn = useServerFn(getLiveMessageWallet);
  const liveBuyFn = useServerFn(createLiveMessageCheckout);
  const qosOperatorsFn = useServerFn(getQosPayOperators);
  const qosStatusFn = useServerFn(getQosPayPaymentStatus);
  const method: Method | null = search.method ?? null;
  const [provider, setProvider] = useState<Provider | null>(search.provider ?? null);
  const step: "method" | "provider" | "review" = search.step === "review" && search.method && search.provider ? "review" : search.step === "provider" && search.method ? "provider" : "method";
  const [qosPhone, setQosPhone] = useState(tenant.phone ?? "");
  const [qosOperatorId, setQosOperatorId] = useState("");
  const [qosPaymentRef, setQosPaymentRef] = useState<string | null>(search.reference ?? null);
  const [qosPaymentStartedAt, setQosPaymentStartedAt] = useState<number | null>(null);
  const [qosPaymentMessage, setQosPaymentMessage] = useState<string | null>(null);
  const [qosPaymentInstructions, setQosPaymentInstructions] = useState<Record<string, unknown> | null>(null);
  const [qosPaymentContinuationUrl, setQosPaymentContinuationUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [years, setYears] = useState(search.years ?? 1);
  const cfg = useQuery({ queryKey: ["central-payment-config"], queryFn: () => cfgFn(), staleTime: 60000, retry: 1 });
  const domainQuote = useQuery({
    queryKey: ["central-domain-quote", tenant.id, search.domain],
    queryFn: () => quoteFn({ data: { tenantId: tenant.id, domain: search.domain! } }),
    enabled: search.type === "domain" && Boolean(search.domain),
    retry: false,
  });
  const wallet = useQuery({
    queryKey: ["central-live-wallet", tenant.id],
    queryFn: () => liveWalletFn({ data: { tenantId: tenant.id } }),
    enabled: search.type === "live",
    retry: false,
  });
  const qosOperators = useQuery({
    queryKey: ["qospay-operators", tenant.id],
    queryFn: () => qosOperatorsFn({ data: { tenantId: tenant.id } }),
    enabled: step === "provider" && provider === "qospay",
    retry: 1,
    staleTime: 30000,
  });
  const selectedQosOperatorId = qosOperators.data?.some((item) => item.operatorId === qosOperatorId)
    ? qosOperatorId
    : qosOperators.data?.[0]?.operatorId ?? "";
  const qosPaymentStatus = useQuery({
    queryKey: ["qospay-payment-status", tenant.id, search.type, qosPaymentRef],
    queryFn: () => qosStatusFn({ data: { tenantId: tenant.id, type: search.type, transRef: qosPaymentRef! } }),
    enabled: Boolean(qosPaymentRef),
    retry: 1,
    refetchInterval: (query) => {
      const status = String(query.state.data?.status ?? "").toUpperCase();
      if (["FAILED", "CANCELLED", "CANCELED", "INSUFFICIENT_FUNDS", "TEST_MODE", "UNVERIFIED_SUCCESS", "REVERSAL_REVIEW_REQUIRED"].includes(status) || (status === "SUCCESSFUL" && query.state.data?.reconciled)) return false;
      const elapsed = qosPaymentStartedAt ? Date.now() - qosPaymentStartedAt : 0;
      return elapsed < 15000 ? 5000 : elapsed < 60000 ? 15000 : elapsed < 180000 ? 30000 : 60000;
    },
  });
  const prices = usePlanPrices();

  if (!can("billing.manage") && search.type !== "domain") return <Forbidden />;
  if (search.type === "domain" && !can("settings.manage")) return <Forbidden />;
  if (search.type === "subscription" && (!search.plan || !search.cycle || !search.region)) return <InvalidCheckout />;
  if (search.type === "domain" && !search.domain) return <InvalidCheckout />;
  if (search.type === "live" && tenant.sector !== "live_chat") return <InvalidCheckout />;

  const config = cfg.data;
  const mobileMethodAvailable = Boolean(config?.visible.mobile_money && (search.type !== "subscription" || search.region === "africa") && (config.fedapay || config.qospay));
  const cardAvailable = Boolean(config?.visible.card && config.stripe);
  const paypalAvailable = Boolean(config?.visible.paypal && config.paypal);
  const isLive = search.type === "live";
  const methods: Method[] = [
    ...(mobileMethodAvailable ? ["mobile_money" as const] : []),
    ...(!isLive && cardAvailable ? ["card" as const] : []),
    ...(!isLive && paypalAvailable ? ["paypal" as const] : []),
  ];
  const providerOptions = (() => {
    if (method === "mobile_money") return [
      ...(config?.fedapay ? [{ id: "fedapay" as const, title: "FedaPay", description: "Paiement Mobile Money via FedaPay", logo: "fedapay" }] : []),
      ...(config?.qospay ? [{ id: "qospay" as const, title: "QOSPAY", description: "Paiement Mobile Money via QOSPAY", logo: "qospay" }] : []),
    ];
    if (method === "card" && config?.stripe) return [{ id: "stripe" as const, title: "Stripe", description: "Paiement sécurisé par carte bancaire", logo: "stripe" }];
    if (method === "paypal" && config?.paypal) return [{ id: "paypal" as const, title: "PayPal", description: "Paiement avec votre compte PayPal", logo: "paypal" }];
    return [];
  })();
  const priceRow = prices.data?.find((item) => item.plan_code === search.plan && item.region === search.region);
  const subscriptionAmount = priceRow ? Number(search.cycle === "yearly" ? priceRow.yearly : priceRow.monthly) : null;
  const domainPrice = domainQuote.data?.status === "ok" ? domainQuote.data.price * years : null;
  const liveQuantity = search.quantity ?? 100;
  const liveUnit = wallet.data?.pricing.unit_price_fcfa ?? 25;
  const amount = search.type === "subscription" ? subscriptionAmount : search.type === "domain" ? domainPrice : liveQuantity * liveUnit;
  const currency = search.type === "live" ? "XOF" : search.type === "domain" ? "USD" : priceRow?.currency ?? "EUR";
  const displayAmount = provider === "qospay" && search.type === "domain" && domainPrice != null && domainQuote.data?.status === "ok" ? Math.round(domainPrice * domainQuote.data.xofRate) : amount;
  const displayCurrency = provider === "qospay" && search.type === "domain" ? "XOF" : currency;

  function chooseMethod(next: Method) {
    setProvider(null);
    setQosPaymentRef(null);
    void navigate({ search: (previous) => ({ ...previous, step: "provider", method: next, provider: undefined, reference: undefined }) });
  }

  function chooseProvider(next: Provider) {
    setProvider(next);
    void navigate({ search: (previous) => ({ ...previous, step: "provider", provider: next, reference: undefined }) });
  }

  function goToReview() {
    if (!provider) return;
    void navigate({ search: (previous) => ({ ...previous, step: "review", provider }) });
  }

  function backToProviders() {
    void navigate({ search: (previous) => ({ ...previous, step: "provider", reference: undefined }) });
  }

  async function payNow() {
    if (!method || !provider || busy) return;
    if (provider === "qospay" && qosPaymentRef && qosPaymentStatus.data?.status !== "FAILED") {
      toast.error("Une demande QOSPAY est déjà en cours. Attendez la vérification avant de recommencer.");
      return;
    }
    if (provider === "qospay" && qosPhone.replace(/\D/g, "").length < 8) {
      toast.error("Saisissez un numéro de téléphone valide.");
      return;
    }
    if (provider === "qospay" && (!selectedQosOperatorId || qosOperators.isLoading || qosOperators.isError)) {
      toast.error("Sélectionnez un opérateur QOSPAY disponible.");
      return;
    }
    setBusy(true);
    try {
      let result: { status: string; url?: string; reference?: string; message?: string; instructions?: Record<string, unknown> | null; continuationUrl?: string };
      if (search.type === "subscription") {
        const base = { tenantId: tenant.id, plan: search.plan!, cycle: search.cycle!, region: search.region! };
        if (provider === "stripe") result = await subscriptionCardFn({ data: base });
        else result = await subscriptionAltFn({ data: { ...base, provider: provider as "paypal" | "fedapay" | "qospay", ...(provider === "qospay" ? { qosPhone: qosPhone.trim(), qosOperatorId: selectedQosOperatorId } : {}) } });
      } else if (search.type === "domain") {
        result = await domainBuyFn({ data: { tenantId: tenant.id, domain: search.domain!, years, provider, ...(provider === "qospay" ? { qosPhone: qosPhone.trim(), qosOperatorId: selectedQosOperatorId } : {}) } });
      } else {
        if (provider !== "fedapay" && provider !== "qospay") throw new Error("method_unavailable");
        result = await liveBuyFn({ data: { tenantId: tenant.id, quantity: liveQuantity, provider, ...(provider === "qospay" ? { qosPhone: qosPhone.trim(), qosOperatorId: selectedQosOperatorId } : {}) } });
      }
      if (result.status === "redirect" && "url" in result && result.url) {
        window.location.assign(result.url);
        return;
      }
      if (result.status === "pending") {
        if (provider === "qospay" && result.reference) {
          setQosPaymentRef(result.reference);
          void navigate({ search: (previous) => ({ ...previous, step: "review", provider: "qospay", reference: result.reference }) });
          setQosPaymentStartedAt(Date.now());
          setQosPaymentMessage(result.message ?? "Demande de paiement transmise. Attendez la confirmation de votre opérateur.");
          setQosPaymentInstructions(result.instructions ?? null);
          setQosPaymentContinuationUrl(result.continuationUrl ?? null);
          toast.success("Demande transmise à QOSPAY. En attente du statut opérateur.");
        } else {
          toast.success("Demande envoyée. Confirmez le paiement sur votre téléphone. Le service sera activé après confirmation effective.");
        }
        setBusy(false);
        return;
      }
      if (result.status === "failed") toast.error(result.message ?? "QOSPAY a refusé la demande. Aucun paiement n'a été confirmé.");
      else if (result.status === "not_configured") toast.error("Ce prestataire n'est pas disponible pour cette opération.");
      else toast.error("Le paiement n'a pas pu être initialisé. Aucun règlement n'a été confirmé.");
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";
      const messages: Record<string, string> = {
        payment_phone_required: "Saisissez un numéro Mobile Money valide pour recevoir la demande de paiement.",
        payment_email_required: "Une adresse e-mail valide est nécessaire pour ce paiement.",
        qospay_operator_discovery_failed: "Les opérateurs QOSPAY ne sont pas disponibles pour le moment.",
        qospay_operator_unavailable: "Aucun opérateur compatible n'est actif pour le pays de cet espace.",
        qospay_collection_failed: "La demande de paiement a été refusée. Aucun paiement n'a été confirmé.",
        qospay_intent_persistence_failed: "Impossible d'enregistrer la demande avant son envoi. Aucun paiement n'a été demandé.",
        qospay_authentication_failed: "QOSPAY refuse l'accès au service pour ce compte ou cette adresse IP. Contactez leur support.",
        invalid_plan: "Cette offre n'est plus disponible au tarif demandé.",
        unavailable: "Ce domaine n'est plus disponible.",
        provider_error: "Le prestataire n'a pas pu démarrer le paiement.",
        forbidden: "Vous ne disposez pas des droits nécessaires pour cette opération.",
      };
      toast.error(messages[detail] ?? "Impossible d'initialiser le paiement. Aucun paiement n'a été confirmé.");
    } finally {
      setBusy(false);
    }
  }

  const description = search.type === "subscription" ? `Offre ${search.plan === "business" ? "Business" : "Pro"} · ${search.cycle === "yearly" ? "Facturation annuelle" : "Facturation mensuelle"}` : search.type === "domain" ? search.domain : `${liveQuantity.toLocaleString("fr-FR")} messages prépayés`;
  const providerTitle = step === "review" ? "Vérifier et payer" : method === "mobile_money" ? "Choisir un prestataire" : method === "card" ? "Choisir le paiement par carte" : "Choisir PayPal";
  

  return <main className="mx-auto w-full max-w-5xl px-3 pb-6 pt-2 sm:px-5 sm:pb-10 md:px-6">
    <Link to="/app/$slug" params={{ slug: tenant.slug }} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Retour à l'espace</Link>
    <div className="mt-3 overflow-hidden rounded-2xl border bg-card shadow-soft sm:mt-5 sm:rounded-3xl">
      <div className="border-b bg-gradient-to-br from-pink/10 via-background to-background px-4 py-5 sm:px-7 sm:py-7">
        <div className="flex min-w-0 items-center gap-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-pink/15 text-pink sm:h-11 sm:w-11 sm:rounded-2xl"><LockKeyhole className="h-5 w-5" /></div><div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[.14em] text-pink sm:text-xs">ElooGo · Paiement sécurisé</p><h1 className="mt-1 break-words text-xl font-semibold tracking-tight sm:text-2xl md:text-3xl">{step === "method" ? "Comment souhaitez-vous payer ?" : providerTitle}</h1></div></div>
        {step === "method" && <p className="mt-2 text-xs text-muted-foreground sm:text-sm">Sélectionnez un moyen de paiement.</p>}
      </div>
      <div className="grid min-w-0 gap-0 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="min-w-0 space-y-4 p-4 sm:space-y-5 sm:p-6 md:p-8">
          {step === "method" ? <>
            <div><h2 className="font-semibold">Moyens de paiement</h2></div>
            {cfg.isLoading ? <Loading /> : methods.length === 0 ? <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">Aucun moyen de paiement n'est actuellement disponible pour cette opération.</div> : <div className="grid gap-3 sm:grid-cols-2">
              {methods.map((item) => <button key={item} type="button" onClick={() => chooseMethod(item)} className="group flex min-h-32 min-w-0 flex-col items-start rounded-xl border bg-background p-3 text-left transition hover:border-pink/60 hover:shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink sm:min-h-36 sm:rounded-2xl sm:p-5">
                <div className="flex h-16 w-full min-w-0 items-center justify-center rounded-lg border border-slate-200/80 bg-white px-2 sm:h-20 sm:rounded-xl sm:px-3">
                  {item === "mobile_money" ? <PaymentLogo method="mobile-money" className="h-12 w-full max-w-[250px] sm:h-16" /> : item === "card" ? <PaymentLogo method="card" className="h-12 w-full max-w-[250px] sm:h-16" /> : <PaymentLogo method="paypal" className="h-9 w-32 sm:h-10 sm:w-36" />}
                </div>
                <span className="mt-3 block text-sm font-semibold sm:mt-4 sm:text-base">{item === "mobile_money" ? "Mobile Money" : item === "card" ? "Carte bancaire" : "PayPal"}</span>
                <span className="mt-1 text-xs leading-5 text-muted-foreground sm:text-sm">{item === "mobile_money" ? "Opérateurs disponibles dans le pays du client" : item === "card" ? "Visa, Mastercard et cartes compatibles" : "Lorsque PayPal est activé"}</span>
                
              </button>)}
            </div>}
          </> : <>
            <button type="button" onClick={() => { setProvider(null); void navigate({ search: (previous) => ({ ...previous, step: undefined, method: undefined }) }); }} className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Changer de moyen de paiement</button>
            <div><h2 className="font-semibold">{providerTitle}</h2></div>
            {providerOptions.length ? <div className="grid gap-3 sm:grid-cols-2">
              {providerOptions.map((item) => <button key={item.id} type="button" onClick={() => chooseProvider(item.id)} className={`flex min-h-20 min-w-0 items-center gap-3 rounded-xl border p-3 text-left transition hover:border-pink/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink sm:min-h-24 sm:gap-4 sm:rounded-2xl sm:p-4 ${provider === item.id ? "border-pink bg-pink/5 ring-2 ring-pink/15" : "bg-background"}`}>
                <div className="flex h-12 w-24 shrink-0 items-center justify-center rounded-lg border bg-white p-2 sm:h-14 sm:w-28 sm:rounded-xl"><PaymentLogo method={item.logo} className="h-9 w-full sm:h-10" /></div>
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold sm:text-base">{item.title}</span></span>
                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${provider === item.id ? "border-pink bg-pink text-white" : ""}`}>{provider === item.id && <Check className="h-3 w-3" />}</span>
              </button>)}
            </div> : <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">{method === "mobile_money" ? "Aucun prestataire Mobile Money ne dispose actuellement d'une route active pour ce pays." : "Ce prestataire n'est pas activé pour cette opération."}</div>}
            {qosPaymentRef && provider === "qospay" && <div className="rounded-xl border bg-background p-3 sm:rounded-2xl sm:p-4">
              <div className="flex items-center gap-2">
                {["SUCCESSFUL"].includes(String(qosPaymentStatus.data?.status ?? "")) && qosPaymentStatus.data?.reconciled ? <Check className="h-5 w-5 text-success" /> : ["FAILED", "INSUFFICIENT_FUNDS", "CANCELLED", "CANCELED"].includes(String(qosPaymentStatus.data?.status ?? "")) ? <CircleX className="h-5 w-5 text-destructive" /> : ["REVERSAL_REVIEW_REQUIRED", "TEST_MODE", "UNVERIFIED_SUCCESS"].includes(String(qosPaymentStatus.data?.status ?? "")) ? <AlertCircle className="h-5 w-5 text-amber-600" /> : <Loader2 className="h-4 w-4 animate-spin text-pink" />}
                <p className="text-sm font-semibold">
                  {qosPaymentStatus.data?.status === "SUCCESSFUL" && qosPaymentStatus.data.reconciled ? "Paiement confirmé" :
                    qosPaymentStatus.data?.status === "SUCCESSFUL" ? "Succès annoncé · vérification requise" :
                    qosPaymentStatus.data?.status === "TEST_MODE" ? "Environnement de test QOSPAY" :
                    qosPaymentStatus.data?.status === "UNVERIFIED_SUCCESS" ? "Confirmation incomplète" :
                    qosPaymentStatus.data?.status === "INSUFFICIENT_FUNDS" ? "Solde insuffisant" :
                    ["FAILED", "CANCELLED", "CANCELED"].includes(String(qosPaymentStatus.data?.status ?? "")) ? "Paiement non abouti" :
                    qosPaymentStatus.data?.status === "REVERSAL_REVIEW_REQUIRED" ? "Paiement en vérification par QOSPAY" :
                    "En attente de confirmation opérateur"}
                </p>
              </div>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">{qosPaymentStatus.data?.message ?? qosPaymentMessage ?? "La demande est transmise à QOSPAY. Attendez la notification de votre opérateur."}</p>
              {qosPaymentInstructions && Object.entries(qosPaymentInstructions).filter(([, value]) => typeof value === "string" || typeof value === "number").map(([key, value]) =>
                <div key={key} className="mt-2 flex flex-wrap justify-between gap-2 border-t pt-2 text-xs"><span className="text-muted-foreground">{key.replace(/([A-Z])/g, " $1")}</span><span className="break-all font-medium">{String(value)}</span></div>
              )}
              {qosPaymentContinuationUrl && <a href={qosPaymentContinuationUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-10 items-center justify-center rounded-xl border px-4 text-sm font-semibold transition hover:border-pink hover:text-pink">Continuer le paiement</a>}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="break-all text-[11px] text-muted-foreground">Référence : {qosPaymentRef}</p>
                {!["SUCCESSFUL", "FAILED", "INSUFFICIENT_FUNDS", "TEST_MODE", "UNVERIFIED_SUCCESS", "CANCELLED", "CANCELED", "REVERSAL_REVIEW_REQUIRED"].includes(String(qosPaymentStatus.data?.status ?? "")) && <button type="button" onClick={() => void qosPaymentStatus.refetch()} disabled={qosPaymentStatus.isFetching} className="inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-xs font-medium transition hover:border-pink hover:text-pink disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${qosPaymentStatus.isFetching ? "animate-spin" : ""}`} />Vérifier maintenant</button>}
              </div>
              {qosPaymentStatus.isError && <p className="mt-2 text-xs text-amber-700">Le statut n’a pas pu être récupéré pour le moment. Ne relancez pas le paiement avant vérification.</p>}
              {qosPaymentStatus.data?.status === "SUCCESSFUL" && qosPaymentStatus.data.reconciled && <Link to="/app/$slug" params={{ slug: tenant.slug }} className="mt-3 inline-flex items-center text-sm font-semibold text-pink hover:underline">Revenir à mon espace</Link>}
              {["FAILED", "INSUFFICIENT_FUNDS", "CANCELLED", "CANCELED"].includes(String(qosPaymentStatus.data?.status ?? "")) && <p className="mt-2 text-xs text-muted-foreground">Aucun crédit n’a été ajouté. Vous pouvez corriger les informations puis effectuer une nouvelle tentative.</p>}
            </div>}
          </> : step === "provider" ? <>
            <button type="button" onClick={() => { void navigate({ search: (previous) => ({ ...previous, step: undefined, method: undefined, provider: undefined }) }); }} className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Changer de moyen de paiement</button>
            <div><h2 className="font-semibold">{providerTitle}</h2><p className="mt-1 text-sm text-muted-foreground">Sélectionnez le prestataire que vous souhaitez utiliser.</p></div>
            {providerOptions.length ? <div className="grid gap-3 sm:grid-cols-2">
              {providerOptions.map((item) => <button key={item.id} type="button" onClick={() => chooseProvider(item.id)} className={`flex min-h-20 min-w-0 items-center gap-3 rounded-xl border p-3 text-left transition hover:border-pink/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink sm:min-h-24 sm:gap-4 sm:rounded-2xl sm:p-4 ${provider === item.id ? "border-pink bg-pink/5 ring-2 ring-pink/15" : "bg-background"}`}>
                <div className="flex h-12 w-24 shrink-0 items-center justify-center rounded-lg border bg-white p-2 sm:h-14 sm:w-28 sm:rounded-xl"><PaymentLogo method={item.logo} className="h-9 w-full sm:h-10" /></div>
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold sm:text-base">{item.title}</span><span className="mt-1 block text-xs text-muted-foreground">{item.description}</span></span>
                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${provider === item.id ? "border-pink bg-pink text-white" : ""}`}>{provider === item.id && <Check className="h-3 w-3" />}</span>
              </button>)}
            </div> : <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">{method === "mobile_money" ? "Aucun prestataire Mobile Money ne dispose actuellement d'une route active pour ce pays." : "Ce prestataire n'est pas activé pour cette opération."}</div>}
          </> : <>
            <button type="button" onClick={backToProviders} className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Retour aux prestataires</button>
            <div className="rounded-2xl border bg-background p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-24 shrink-0 items-center justify-center rounded-xl border bg-white p-2"><PaymentLogo method={provider === "qospay" ? "qospay" : provider === "fedapay" ? "fedapay" : provider === "stripe" ? "stripe" : "paypal"} className="h-9 w-full" /></div>
                <div className="min-w-0"><p className="text-xs text-muted-foreground">Prestataire sélectionné</p><p className="font-semibold">{providerOptions.find((item) => item.id === provider)?.title ?? "Paiement sécurisé"}</p><p className="text-xs text-muted-foreground">{description}</p></div>
              </div>
            </div>
            {provider === "qospay" ? <>
{provider === "qospay" && <div className="min-w-0 rounded-xl border bg-background p-3 sm:rounded-2xl sm:p-4">
              <p className="text-sm font-semibold">Paiement Mobile Money avec QOSPAY</p>
              <div className="mt-3 space-y-3">
                <div className="space-y-2">
                  <label htmlFor="qospay-operator" className="block text-sm font-medium">Votre opérateur</label>
                  {qosOperators.isLoading ? <div className="rounded-xl border px-3 py-3 text-sm text-muted-foreground">Chargement des opérateurs disponibles…</div>
                    : qosOperators.isError ? <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-3 text-sm">Impossible de charger les opérateurs QOSPAY. Réessayez dans un instant.</div>
                    : qosOperators.data?.length ? <select id="qospay-operator" value={selectedQosOperatorId} onChange={(event) => setQosOperatorId(event.target.value)} className="h-11 w-full rounded-xl border bg-background px-3 text-base outline-none transition focus:border-pink focus:ring-2 focus:ring-pink/20">
                      {qosOperators.data.map((item) => <option key={item.operatorId} value={item.operatorId}>{item.description}</option>)}
                    </select>
                    : <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-3 text-sm">Aucun opérateur de collecte QOSPAY n’est actuellement activé pour ce pays et cette devise.</div>}
                </div>
                <div className="space-y-2">
                  <label htmlFor="qospay-phone" className="block text-sm font-medium">Numéro Mobile Money</label>
                  <input id="qospay-phone" type="tel" inputMode="tel" autoComplete="tel" value={qosPhone} onChange={(event) => setQosPhone(event.target.value)} placeholder="Ex. +229 01 23 45 67 89" className="h-11 w-full rounded-xl border bg-background px-3 text-base outline-none transition focus:border-pink focus:ring-2 focus:ring-pink/20" />
                </div>
                <p className="text-xs leading-5 text-muted-foreground">Une demande de paiement sera envoyée sur ce numéro. Validez-la depuis votre téléphone. ElooGo vérifiera automatiquement le statut auprès de QOSPAY.</p>
              </div>
            </div>}
            </> : <div className="rounded-xl border bg-background p-4 text-sm text-muted-foreground">Vérifiez le récapitulatif à droite, puis cliquez sur le bouton de paiement pour continuer chez le prestataire.</div>}
{qosPaymentRef && provider === "qospay" && <div className="rounded-xl border bg-background p-3 sm:rounded-2xl sm:p-4">
              <div className="flex items-center gap-2">
                {qosPaymentStatus.data?.status === "SUCCESSFUL" ? <Check className="h-5 w-5 text-success" /> : qosPaymentStatus.data?.status === "FAILED" ? <CircleX className="h-5 w-5 text-destructive" /> : qosPaymentStatus.data?.status === "REVERSAL_REVIEW_REQUIRED" ? <AlertCircle className="h-5 w-5 text-amber-600" /> : <Loader2 className="h-4 w-4 animate-spin text-pink" />}
                <p className="text-sm font-semibold">
                  {qosPaymentStatus.data?.status === "SUCCESSFUL" ? (qosPaymentStatus.data.reconciled ? "Paiement confirmé" : "Paiement reçu · activation en cours") :
                    qosPaymentStatus.data?.status === "FAILED" ? "Paiement non abouti" :
                    qosPaymentStatus.data?.status === "REVERSAL_REVIEW_REQUIRED" ? "Paiement en vérification par QOSPAY" :
                    "En attente de votre confirmation"}
                </p>
              </div>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">{qosPaymentMessage ?? "Confirmez la demande sur votre téléphone. Le statut est vérifié automatiquement."}</p>
              {qosPaymentInstructions && Object.entries(qosPaymentInstructions).filter(([, value]) => typeof value === "string" || typeof value === "number").map(([key, value]) =>
                <div key={key} className="mt-2 flex flex-wrap justify-between gap-2 border-t pt-2 text-xs"><span className="text-muted-foreground">{key.replace(/([A-Z])/g, " $1")}</span><span className="break-all font-medium">{String(value)}</span></div>
              )}
              {qosPaymentContinuationUrl && <a href={qosPaymentContinuationUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-10 items-center justify-center rounded-xl border px-4 text-sm font-semibold transition hover:border-pink hover:text-pink">Continuer le paiement</a>}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="break-all text-[11px] text-muted-foreground">Référence : {qosPaymentRef}</p>
                {qosPaymentStatus.data?.status !== "SUCCESSFUL" && qosPaymentStatus.data?.status !== "FAILED" && <button type="button" onClick={() => void qosPaymentStatus.refetch()} disabled={qosPaymentStatus.isFetching} className="inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-xs font-medium transition hover:border-pink hover:text-pink disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${qosPaymentStatus.isFetching ? "animate-spin" : ""}`} />Vérifier maintenant</button>}
              </div>
              {qosPaymentStatus.isError && <p className="mt-2 text-xs text-amber-700">Le statut n’a pas pu être récupéré pour le moment. Ne relancez pas le paiement avant vérification.</p>}
              {qosPaymentStatus.data?.status === "SUCCESSFUL" && qosPaymentStatus.data.reconciled && <Link to="/app/$slug" params={{ slug: tenant.slug }} className="mt-3 inline-flex items-center text-sm font-semibold text-pink hover:underline">Revenir à mon espace</Link>}
              {qosPaymentStatus.data?.status === "FAILED" && <p className="mt-2 text-xs text-muted-foreground">Vous pouvez revenir à votre espace après vérification de votre transaction.</p>}
            </div>}
            <div className="flex items-start gap-2 rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" /><span>Le paiement ne sera validé et les crédits ne seront ajoutés qu'après confirmation vérifiée auprès du prestataire.</span></div>
          </>}
          {step === "method" && <div className="flex items-start gap-2 rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" /><span>Paiement confirmé uniquement après validation du prestataire.</span></div>}
        </section>
        <aside className="min-w-0 border-t bg-muted/20 p-4 sm:p-6 md:p-8 lg:border-l lg:border-t-0">
          <h2 className="font-semibold">Récapitulatif</h2>
          <p className="mt-3 break-all rounded-xl bg-background p-3 text-sm font-medium [overflow-wrap:anywhere]">{description}</p>
          {search.type === "domain" && <div className="mt-4"><p className="text-xs text-muted-foreground">Durée d'enregistrement</p><div className="mt-2 grid grid-cols-5 gap-1">{[1,2,3,4,5].map((n) => <button key={n} onClick={() => setYears(n)} className={`rounded-lg border py-2 text-sm ${years === n ? "border-pink bg-pink/10 font-semibold" : "bg-background"}`}>{n} an{n > 1 ? "s" : ""}</button>)}</div></div>}
          <dl className="mt-5 space-y-3 border-t pt-4 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><dt className="text-muted-foreground">Montant</dt><dd className="max-w-full break-words text-right font-semibold tabular-nums">{displayAmount == null ? "—" : displayCurrency === "XOF" ? displayAmount.toLocaleString("fr-FR") + " FCFA" : formatPrice(displayAmount, displayCurrency)}</dd></div></dl>
          {step === "provider" && <Button className="mt-6 w-full rounded-full" size="lg" disabled={!provider || providerOptions.length === 0} onClick={goToReview}><ArrowLeft className="mr-2 h-4 w-4 rotate-180" />Continuer</Button>}
          {step === "review" && <Button className="mt-6 w-full rounded-full" size="lg" disabled={busy || !provider || amount == null || (search.type === "domain" && (domainQuote.isLoading || domainQuote.data?.status !== "ok")) || (search.type === "live" && wallet.isLoading) || (provider === "qospay" && (Boolean(qosPaymentRef && !["FAILED", "INSUFFICIENT_FUNDS", "TEST_MODE", "UNVERIFIED_SUCCESS", "CANCELLED", "CANCELED"].includes(String(qosPaymentStatus.data?.status ?? ""))) || qosPhone.replace(/\D/g, "").length < 8 || !selectedQosOperatorId || qosOperators.isLoading || qosOperators.isError))} onClick={payNow}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LockKeyhole className="mr-2 h-4 w-4" />}{provider === "qospay" ? "Payer maintenant" : provider === "fedapay" ? "Payer avec FedaPay" : provider === "stripe" ? "Payer par carte" : "Payer avec PayPal"}</Button>}
          {step === "method" && <p className="mt-6 flex items-center justify-center gap-2 text-center text-xs text-muted-foreground"><LockKeyhole className="h-3.5 w-3.5" />Vous choisirez ensuite le prestataire</p>}
          {step === "provider" && <p className="mt-3 text-center text-[11px] text-muted-foreground">Vous pourrez vérifier le montant avant de payer.</p>}
          {step === "review" && <div className="mt-4 rounded-xl border bg-background p-3 text-xs text-muted-foreground"><p className="font-semibold text-foreground">Montant avant validation</p><p className="mt-1">Le montant affiché est celui envoyé à QOSPAY. Les éventuels frais opérateur ne sont pas communiqués par l’API ElooGo avant la demande ; vérifiez le montant total affiché sur votre écran Mobile Money avant de confirmer.</p></div>}
          <p className="mt-3 text-center text-[11px] text-muted-foreground">Paiement sécurisé</p>
        </aside>
      </div>
    </div>
  </main>;
}

function Loading() { return <div className="grid min-h-24 place-items-center rounded-xl border p-5 text-sm text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />Chargement…</div>; }
function InvalidCheckout() { return <div className="mx-auto max-w-xl rounded-2xl border bg-card p-8 text-center"><h1 className="text-lg font-semibold">Lien de paiement incomplet</h1><p className="mt-2 text-sm text-muted-foreground">Retournez à votre espace et relancez l'opération.</p></div>; }

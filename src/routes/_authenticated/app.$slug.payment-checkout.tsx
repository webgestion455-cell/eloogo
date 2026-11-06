import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { z } from "zod";
import { ArrowLeft, ArrowRight, Check, LockKeyhole, ShieldCheck, Wallet, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useTenant } from "@/modules/tenant-context";
import { Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { PaymentLogo } from "@/components/payments/PaymentNetworkLogos";
import { paymentsConfigured, getQosPayOperators, createSubscriptionCheckout, createAltCheckout } from "@/lib/payments.functions";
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
  step: z.enum(["method", "provider"]).optional(),
  method: z.enum(["mobile_money", "card", "paypal"]).optional(),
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
  const cfgFn = useServerFn(paymentsConfigured);
  const operatorsFn = useServerFn(getQosPayOperators);
  const quoteFn = useServerFn(quoteDomain);
  const domainBuyFn = useServerFn(purchaseDomain);
  const subscriptionCardFn = useServerFn(createSubscriptionCheckout);
  const subscriptionAltFn = useServerFn(createAltCheckout);
  const liveWalletFn = useServerFn(getLiveMessageWallet);
  const liveBuyFn = useServerFn(createLiveMessageCheckout);
  const [method, setMethod] = useState<Method | null>(search.method ?? null);
  const [provider, setProvider] = useState<Provider | null>(null);
  const [step, setStep] = useState<"method" | "provider">(search.step === "provider" && search.method ? "provider" : "method");
  const [operatorId, setOperatorId] = useState("");
  const [busy, setBusy] = useState(false);
  const [years, setYears] = useState(search.years ?? 1);
  const cfg = useQuery({ queryKey: ["central-payment-config"], queryFn: () => cfgFn(), staleTime: 60000, retry: 1 });
  const operators = useQuery({ queryKey: ["central-payment-operators", tenant.id], queryFn: () => operatorsFn({ data: { tenantId: tenant.id } }), staleTime: 60000, retry: 1 });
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
  const prices = usePlanPrices();

  if (!can("billing.manage") && search.type !== "domain") return <Forbidden />;
  if (search.type === "domain" && !can("settings.manage")) return <Forbidden />;
  if (search.type === "subscription" && (!search.plan || !search.cycle || !search.region)) return <InvalidCheckout />;
  if (search.type === "domain" && !search.domain) return <InvalidCheckout />;
  if (search.type === "live" && tenant.sector !== "live_chat") return <InvalidCheckout />;

  const config = cfg.data;
  const operatorList = operators.data ?? [];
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
      ...(config?.qospay ? [{ id: "qospay" as const, title: "QOSPAY", description: operatorList.length ? "Paiement Mobile Money via QOSPAY" : "Compte QOSPAY activé · routes opérateur en cours de vérification", logo: "qospay" }] : []),
    ];
    if (method === "card" && config?.stripe) return [{ id: "stripe" as const, title: "Stripe", description: "Paiement sécurisé par carte bancaire", logo: "stripe" }];
    if (method === "paypal" && config?.paypal) return [{ id: "paypal" as const, title: "PayPal", description: "Paiement avec votre compte PayPal", logo: "paypal" }];
    return [];
  })();
  const selectedOperator = operatorList.find((item) => item.operatorId === operatorId) ?? operatorList[0];
  const priceRow = prices.data?.find((item) => item.plan_code === search.plan && item.region === search.region);
  const subscriptionAmount = priceRow ? Number(search.cycle === "yearly" ? priceRow.yearly : priceRow.monthly) : null;
  const domainPrice = domainQuote.data?.status === "ok" ? domainQuote.data.price * years : null;
  const liveQuantity = search.quantity ?? 100;
  const liveUnit = wallet.data?.pricing.unit_price_fcfa ?? 25;
  const amount = search.type === "subscription" ? subscriptionAmount : search.type === "domain" ? domainPrice : liveQuantity * liveUnit;
  const currency = search.type === "live" ? "XOF" : search.type === "domain" ? "USD" : priceRow?.currency ?? "EUR";

  function chooseMethod(next: Method) {
    const params = new URLSearchParams(window.location.search);
    params.set("step", "provider");
    params.set("method", next);
    window.location.assign(`/app/${tenant.slug}/payment-checkout?${params.toString()}`);
  }

  async function payNow() {
    if (!method || !provider || busy) return;
    if (provider === "qospay" && !selectedOperator) {
      toast.error("Aucun opérateur QOSPAY actif n'est disponible pour ce pays.");
      return;
    }
    setBusy(true);
    try {
      let result: { status: string; url?: string } | { status: "pending" | "not_configured" };
      if (search.type === "subscription") {
        const base = { tenantId: tenant.id, plan: search.plan!, cycle: search.cycle!, region: search.region! };
        if (provider === "stripe") result = await subscriptionCardFn({ data: base });
        else result = await subscriptionAltFn({ data: { ...base, provider: provider as "paypal" | "fedapay" | "qospay", ...(provider === "qospay" && selectedOperator ? { qosOperatorId: selectedOperator.operatorId } : {}) } });
      } else if (search.type === "domain") {
        result = await domainBuyFn({ data: { tenantId: tenant.id, domain: search.domain!, years, provider, ...(provider === "qospay" && selectedOperator ? { qosOperatorId: selectedOperator.operatorId } : {}) } });
      } else {
        if (provider !== "fedapay" && provider !== "qospay") throw new Error("method_unavailable");
        result = await liveBuyFn({ data: { tenantId: tenant.id, quantity: liveQuantity, provider, ...(provider === "qospay" && selectedOperator ? { qosOperatorId: selectedOperator.operatorId } : {}) } });
      }
      if (result.status === "redirect" && "url" in result && result.url) {
        window.location.assign(result.url);
        return;
      }
      if (result.status === "pending") {
        toast.success("Demande envoyée. Confirmez le paiement sur votre téléphone. Le service sera activé après confirmation effective.");
        setBusy(false);
        return;
      }
      if (result.status === "not_configured") toast.error("Ce prestataire n'est pas disponible pour cette opération.");
      else toast.error("Le paiement n'a pas pu être initialisé. Aucun règlement n'a été confirmé.");
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";
      const messages: Record<string, string> = {
        payment_phone_required: "Ajoutez un numéro de téléphone valide aux coordonnées de votre espace.",
        payment_email_required: "Une adresse e-mail valide est nécessaire pour ce paiement.",
        qospay_operator_discovery_failed: "Les opérateurs QOSPAY ne sont pas disponibles pour le moment.",
        qospay_operator_unavailable: "Aucun opérateur compatible n'est actif pour le pays de cet espace.",
        qospay_collection_failed: "La demande de paiement a été refusée. Aucun paiement n'a été confirmé.",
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

  const title = search.type === "subscription" ? "Votre abonnement ElooGo" : search.type === "domain" ? "Votre nom de domaine" : "Crédits ElooGo Live";
  const description = search.type === "subscription" ? `Offre ${search.plan === "business" ? "Business" : "Pro"} · ${search.cycle === "yearly" ? "Facturation annuelle" : "Facturation mensuelle"}` : search.type === "domain" ? search.domain : `${liveQuantity.toLocaleString("fr-FR")} messages prépayés`;
  const providerTitle = method === "mobile_money" ? "Choisissez votre prestataire Mobile Money" : method === "card" ? "Choisissez le prestataire de carte" : "Choisissez votre prestataire";
  

  return <main className="mx-auto w-full max-w-5xl px-1 pb-10">
    <Link to="/app/$slug" params={{ slug: tenant.slug }} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Retour à l'espace</Link>
    <div className="mt-5 overflow-hidden rounded-3xl border bg-card shadow-soft">
      <div className="border-b bg-gradient-to-br from-pink/10 via-background to-background px-5 py-7 sm:px-8">
        <div className="flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-2xl bg-pink/15 text-pink"><LockKeyhole className="h-5 w-5" /></div><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-pink">ElooGo · Paiement sécurisé</p><h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{step === "method" ? "Comment souhaitez-vous payer ?" : providerTitle}</h1></div></div>
        <p className="mt-3 text-sm text-muted-foreground">{step === "method" ? "Sélectionnez votre moyen de paiement. Vous choisirez ensuite le prestataire." : "Choisissez le prestataire qui traitera votre paiement. ElooGo ne changera jamais votre choix automatiquement."}</p>
      </div>
      <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="space-y-5 p-5 sm:p-8">
          {step === "method" ? <>
            <div><h2 className="font-semibold">Moyens de paiement disponibles</h2><p className="mt-1 text-sm text-muted-foreground">Les options affichées sont compatibles avec votre opération et votre pays.</p></div>
            {cfg.isLoading ? <Loading /> : methods.length === 0 ? <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">Aucun moyen de paiement n'est actuellement disponible pour cette opération.</div> : <div className="grid gap-3 sm:grid-cols-2">
              {methods.map((item) => <button key={item} type="button" onClick={() => chooseMethod(item)} className="group flex min-h-36 flex-col items-start rounded-2xl border bg-background p-4 text-left transition hover:-translate-y-0.5 hover:border-pink/60 hover:shadow-soft sm:p-5">
                <div className="flex h-14 w-full items-center justify-center rounded-xl border border-slate-200/80 bg-white px-3">
                  {item === "mobile_money" ? <PaymentLogo method="mobile-money" className="h-10 w-full max-w-[230px]" /> : item === "card" ? <PaymentLogo method="card" className="h-10 w-full max-w-[230px]" /> : <PaymentLogo method="paypal" className="h-10 w-36" />}
                </div>
                <span className="mt-4 block font-semibold">{item === "mobile_money" ? "Mobile Money" : item === "card" ? "Carte bancaire" : "PayPal"}</span>
                <span className="mt-1 text-sm leading-5 text-muted-foreground">{item === "mobile_money" ? "Opérateurs disponibles dans le pays du client" : item === "card" ? "Visa, Mastercard et cartes compatibles" : "Lorsque PayPal est activé"}</span>
                <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-pink">Continuer <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" /></span>
              </button>)}
            </div>}
          </> : <>
            <button type="button" onClick={() => { const params = new URLSearchParams(window.location.search); params.delete("step"); params.delete("method"); window.location.assign(`/app/${tenant.slug}/payment-checkout?${params.toString()}`); }} className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Changer de moyen de paiement</button>
            <div><h2 className="font-semibold">{providerTitle}</h2><p className="mt-1 text-sm text-muted-foreground">Votre sélection reste sous votre contrôle à chaque étape.</p></div>
            {method === "mobile_money" && config?.qospay && operators.isLoading ? <Loading /> : providerOptions.length ? <div className="grid gap-3 sm:grid-cols-2">
              {providerOptions.map((item) => <button key={item.id} type="button" onClick={() => setProvider(item.id)} className={`flex min-h-28 items-center gap-4 rounded-2xl border p-4 text-left transition hover:border-pink/60 ${provider === item.id ? "border-pink bg-pink/5 ring-2 ring-pink/15" : "bg-background"}`}>
                <div className="flex h-14 w-28 shrink-0 items-center justify-center rounded-xl border bg-white p-2"><PaymentLogo method={item.logo} className="h-10 w-full" /></div>
                <span className="min-w-0 flex-1"><span className="block font-semibold">{item.title}</span><span className="mt-1 block text-xs leading-5 text-muted-foreground">{item.description}</span></span>
                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${provider === item.id ? "border-pink bg-pink text-white" : ""}`}>{provider === item.id && <Check className="h-3 w-3" />}</span>
              </button>)}
            </div> : <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">{method === "mobile_money" ? "Aucun prestataire Mobile Money ne dispose actuellement d'une route active pour ce pays." : "Ce prestataire n'est pas activé pour cette opération."}</div>}
            {provider === "qospay" && <div className="rounded-2xl border bg-background p-4">
              <p className="text-sm font-semibold">Choisissez votre opérateur</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {operatorList.map((item) => <button key={item.countryCode + item.operatorId} type="button" onClick={() => setOperatorId(item.operatorId)} className={`flex items-center gap-3 rounded-xl border p-3 text-left ${(operatorId || operatorList[0]?.operatorId) === item.operatorId ? "border-pink bg-pink/5" : "hover:border-foreground/30"}`}>
                  <PaymentLogo method={item.description + " " + item.name} className="h-9 w-14" /><span className="min-w-0 flex-1"><span className="block text-sm font-medium">{item.description || item.name}</span><span className="block text-xs text-muted-foreground">{item.name}</span></span>
                  {(operatorId || operatorList[0]?.operatorId) === item.operatorId && <Check className="h-4 w-4 text-pink" />}
                </button>)}
              </div>
              {!operatorList.length && <p className="text-sm text-muted-foreground">Aucun opérateur actif n'est disponible.</p>}
              <p className="mt-3 text-xs text-muted-foreground">La demande sera envoyée au numéro de téléphone enregistré dans votre espace.</p>
            </div>}
          </>}
          <div className="flex items-start gap-2 rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" /><span>Ne partagez jamais votre code secret. ElooGo ne considère un paiement comme réglé qu'après confirmation du prestataire.</span></div>
        </section>
        <aside className="border-t bg-muted/20 p-5 sm:p-8 lg:border-l lg:border-t-0">
          <h2 className="font-semibold">Récapitulatif</h2>
          <p className="mt-3 break-words rounded-xl bg-background p-3 text-sm font-medium">{description}</p>
          {search.type === "domain" && <div className="mt-4"><p className="text-xs text-muted-foreground">Durée d'enregistrement</p><div className="mt-2 grid grid-cols-5 gap-1">{[1,2,3,4,5].map((n) => <button key={n} onClick={() => setYears(n)} className={`rounded-lg border py-2 text-sm ${years === n ? "border-pink bg-pink/10 font-semibold" : "bg-background"}`}>{n} an{n > 1 ? "s" : ""}</button>)}</div></div>}
          <dl className="mt-5 space-y-3 border-t pt-4 text-sm"><div className="flex justify-between gap-3"><dt className="text-muted-foreground">Montant</dt><dd className="font-semibold tabular-nums">{amount == null ? "—" : currency === "XOF" ? amount.toLocaleString("fr-FR") + " FCFA" : formatPrice(amount, currency)}</dd></div></dl>
          {step === "provider" && <Button className="mt-6 w-full rounded-full" size="lg" disabled={busy || !provider || amount == null || (search.type === "domain" && (domainQuote.isLoading || domainQuote.data?.status !== "ok")) || (search.type === "live" && wallet.isLoading) || (provider === "qospay" && (!selectedOperator || operators.isLoading))} onClick={payNow}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LockKeyhole className="mr-2 h-4 w-4" />}{provider === "qospay" ? "Continuer avec QOSPAY" : provider === "fedapay" ? "Continuer avec FedaPay" : provider === "stripe" ? "Continuer vers le paiement par carte" : "Continuer avec PayPal"}</Button>}
          {step === "method" && <p className="mt-6 flex items-center justify-center gap-2 text-center text-xs text-muted-foreground"><LockKeyhole className="h-3.5 w-3.5" />Vous choisirez ensuite le prestataire</p>}
          <p className="mt-3 text-center text-[11px] text-muted-foreground">Connexion chiffrée · Paiement sécurisé</p>
        </aside>
      </div>
    </div>
  </main>;
}

function Loading() { return <div className="grid min-h-24 place-items-center rounded-xl border p-5 text-sm text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />Chargement…</div>; }
function InvalidCheckout() { return <div className="mx-auto max-w-xl rounded-2xl border bg-card p-8 text-center"><h1 className="text-lg font-semibold">Lien de paiement incomplet</h1><p className="mt-2 text-sm text-muted-foreground">Retournez à votre espace et relancez l'opération.</p></div>; }

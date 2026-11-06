import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { z } from "zod";
import { ArrowLeft, Check, LockKeyhole, ShieldCheck, Wallet, Loader2 } from "lucide-react";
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
});

export const Route = createFileRoute("/_authenticated/app/$slug/payment-checkout")({
  validateSearch: Search,
  head: () => ({ meta: [{ title: "Paiement sécurisé — ElooGo" }, { name: "description", content: "Choisissez votre moyen de paiement sur la page sécurisée ElooGo." }] }),
  component: UnifiedPaymentCheckout,
});

type Method = "mobile_money" | "card" | "paypal";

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
  const [method, setMethod] = useState<Method>("mobile_money");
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
  const mobileAvailable = Boolean(config && config.visible.mobile_money && (search.type !== "subscription" || search.region === "africa") && ((config.qospay && operatorListAvailable(operators.data)) || config.fedapay));
  const cardAvailable = Boolean(config?.visible.card && config.stripe);
  const paypalAvailable = Boolean(config?.visible.paypal && config.paypal);
  const isLive = search.type === "live";
  const methods: Method[] = [
    ...(mobileAvailable ? ["mobile_money" as const] : []),
    ...(!isLive && cardAvailable ? ["card" as const] : []),
    ...(!isLive && paypalAvailable ? ["paypal" as const] : []),
  ];
  const activeMethod = methods.includes(method) ? method : methods[0];
  const operatorList = operators.data ?? [];
  const selectedOperator = operatorList.find((item) => item.operatorId === operatorId) ?? operatorList[0];
  const mobileProvider = config?.qospay && operatorListAvailable(operatorList) ? "qospay" : "fedapay";
  const priceRow = prices.data?.find((item) => item.plan_code === search.plan && item.region === search.region);
  const subscriptionAmount = priceRow ? Number(search.cycle === "yearly" ? priceRow.yearly : priceRow.monthly) : null;
  const domainPrice = domainQuote.data?.status === "ok" ? domainQuote.data.price * years : null;
  const liveQuantity = search.quantity ?? 100;
  const liveUnit = wallet.data?.pricing.unit_price_fcfa ?? 25;
  const amount = search.type === "subscription" ? subscriptionAmount : search.type === "domain" ? domainPrice : liveQuantity * liveUnit;
  const currency = search.type === "live" ? "XOF" : search.type === "domain" ? "USD" : priceRow?.currency ?? "EUR";

  async function payNow() {
    if (!activeMethod || busy) return;
    setBusy(true);
    try {
      let result: { status: string; url?: string } | { status: "pending" | "not_configured" };
      if (search.type === "subscription") {
        const base = { tenantId: tenant.id, plan: search.plan!, cycle: search.cycle!, region: search.region! };
        if (activeMethod === "card") result = await subscriptionCardFn({ data: base });
        else result = await subscriptionAltFn({ data: { ...base, provider: activeMethod === "paypal" ? "paypal" : mobileProvider, ...(mobileProvider === "qospay" && selectedOperator ? { qosOperatorId: selectedOperator.operatorId } : {}) } });
      } else if (search.type === "domain") {
        result = await domainBuyFn({ data: { tenantId: tenant.id, domain: search.domain!, years, provider: activeMethod === "card" ? "stripe" : activeMethod === "paypal" ? "paypal" : mobileProvider, ...(mobileProvider === "qospay" && selectedOperator ? { qosOperatorId: selectedOperator.operatorId } : {}) } });
      } else {
        if (activeMethod !== "mobile_money") throw new Error("method_unavailable");
        result = await liveBuyFn({ data: { tenantId: tenant.id, quantity: liveQuantity, provider: mobileProvider, ...(mobileProvider === "qospay" && selectedOperator ? { qosOperatorId: selectedOperator.operatorId } : {}) } });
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
      if (result.status === "not_configured") toast.error("Ce moyen de paiement n'est pas disponible pour cette opération.");
      else toast.error("Le paiement n'a pas pu être initialisé. Aucun règlement n'a été confirmé.");
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";
      const messages: Record<string, string> = {
        payment_phone_required: "Ajoutez un numéro de téléphone valide aux coordonnées de votre espace.",
        payment_email_required: "Une adresse e-mail valide est nécessaire pour ce paiement.",
        qospay_operator_discovery_failed: "Les opérateurs de paiement ne sont pas disponibles pour le moment.",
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

  return <main className="mx-auto w-full max-w-5xl px-1 pb-10">
    <Link to="/app/$slug" params={{ slug: tenant.slug }} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Retour à l'espace</Link>
    <div className="mt-5 overflow-hidden rounded-3xl border bg-card shadow-soft">
      <div className="border-b bg-gradient-to-br from-pink/10 via-background to-background px-5 py-7 sm:px-8">
        <div className="flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-2xl bg-pink/15 text-pink"><LockKeyhole className="h-5 w-5" /></div><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-pink">ElooGo · Paiement sécurisé</p><h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Finaliser le paiement</h1></div></div>
        <p className="mt-3 text-sm text-muted-foreground">Choisissez le moyen de paiement qui vous convient. Votre paiement est traité de manière sécurisée.</p>
      </div>
      <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="space-y-5 p-5 sm:p-8">
          <div><h2 className="font-semibold">Moyen de paiement</h2><p className="mt-1 text-sm text-muted-foreground">Les options affichées sont celles activées pour cette opération.</p></div>
          {cfg.isLoading || (config?.qospay && !config.fedapay && operators.isLoading) ? <Loading /> : methods.length === 0 ? <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">Aucun moyen de paiement n'est actuellement disponible.</div> : <div className="grid gap-3 sm:grid-cols-2">
            {methods.map((item) => <button key={item} type="button" onClick={() => setMethod(item)} className={`flex min-h-20 items-center gap-3 rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-soft ${activeMethod === item ? "border-pink bg-pink/5 ring-2 ring-pink/20" : "bg-background hover:border-foreground/30"}`}>
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-muted">{item === "mobile_money" ? <Wallet className="h-5 w-5" /> : item === "card" ? <PaymentLogo method="card" className="h-8 w-14" /> : <PaymentLogo method="paypal" className="h-8 w-12" />}</span>
              <span className="min-w-0 flex-1"><span className="block font-semibold">{item === "mobile_money" ? "Mobile Money" : item === "card" ? "Carte bancaire" : "PayPal"}</span><span className="block text-xs text-muted-foreground">{item === "mobile_money" ? "Paiement par votre opérateur" : item === "card" ? "Visa · Mastercard" : "Compte PayPal"}</span></span>
              <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${activeMethod === item ? "border-pink bg-pink text-white" : ""}`}>{activeMethod === item && <Check className="h-3 w-3" />}</span>
            </button>)}
          </div>}
          {activeMethod === "mobile_money" && <div className="rounded-2xl border bg-background p-4">
            <p className="text-sm font-semibold">Votre opérateur</p>
            {operators.isLoading ? <p className="mt-2 text-xs text-muted-foreground">Chargement des opérateurs disponibles…</p> : operatorList.length ? <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {operatorList.map((item) => <button key={item.countryCode + item.operatorId} type="button" onClick={() => setOperatorId(item.operatorId)} className={`flex items-center gap-3 rounded-xl border p-3 text-left ${(operatorId || operatorList[0]?.operatorId) === item.operatorId ? "border-pink bg-pink/5" : "hover:border-foreground/30"}`}>
                <PaymentLogo method={item.description + " " + item.name} className="h-9 w-12" /><span className="min-w-0 flex-1"><span className="block text-sm font-medium">{item.description || item.name}</span><span className="block text-xs text-muted-foreground">{item.name}</span></span>
              </button>)}
            </div> : <p className="mt-2 text-sm text-muted-foreground">Les opérateurs mobiles actifs pour ce pays seront proposés automatiquement au paiement.</p>}
            <p className="mt-3 text-xs text-muted-foreground">La demande sera envoyée au numéro de téléphone enregistré dans votre espace.</p>
          </div>}
          <div className="flex items-start gap-2 rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" /><span>Ne partagez jamais votre code secret. ElooGo ne considère un paiement comme réglé qu'après confirmation du prestataire.</span></div>
        </section>
        <aside className="border-t bg-muted/20 p-5 sm:p-8 lg:border-l lg:border-t-0">
          <h2 className="font-semibold">Récapitulatif</h2>
          <p className="mt-3 break-words rounded-xl bg-background p-3 text-sm font-medium">{description}</p>
          {search.type === "domain" && <div className="mt-4"><p className="text-xs text-muted-foreground">Durée d'enregistrement</p><div className="mt-2 grid grid-cols-5 gap-1">{[1,2,3,4,5].map((n) => <button key={n} onClick={() => setYears(n)} className={`rounded-lg border py-2 text-sm ${years === n ? "border-pink bg-pink/10 font-semibold" : "bg-background"}`}>{n} an{n > 1 ? "s" : ""}</button>)}</div></div>}
          <dl className="mt-5 space-y-3 border-t pt-4 text-sm"><div className="flex justify-between gap-3"><dt className="text-muted-foreground">Montant</dt><dd className="font-semibold tabular-nums">{amount == null ? "—" : currency === "XOF" ? amount.toLocaleString("fr-FR") + " FCFA" : formatPrice(amount, currency)}</dd></div></dl>
          <Button className="mt-6 w-full rounded-full" size="lg" disabled={busy || !activeMethod || amount == null || (search.type === "domain" && (domainQuote.isLoading || domainQuote.data?.status !== "ok")) || (search.type === "live" && wallet.isLoading) || (activeMethod === "mobile_money" && config?.qospay && operators.isLoading)} onClick={payNow}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LockKeyhole className="mr-2 h-4 w-4" />}Continuer vers le paiement</Button>
          <p className="mt-3 text-center text-[11px] text-muted-foreground">Connexion chiffrée · Paiement sécurisé</p>
        </aside>
      </div>
    </div>
  </main>;
}

function operatorListAvailable(items: unknown) { return Array.isArray(items) && items.length > 0; }

function Loading() { return <div className="grid min-h-24 place-items-center rounded-xl border p-5 text-sm text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />Chargement…</div>; }
function InvalidCheckout() { return <div className="mx-auto max-w-xl rounded-2xl border bg-card p-8 text-center"><h1 className="text-lg font-semibold">Lien de paiement incomplet</h1><p className="mt-2 text-sm text-muted-foreground">Retournez à votre espace et relancez l'opération.</p></div>; }

import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { ArrowLeft, Check, CreditCard, Loader2, Lock, ShieldCheck, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { useTenant } from "@/modules/tenant-context";
import { Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PaymentLogo } from "@/components/payments/PaymentLogos";
import { normalizePaymentCountry } from "@/lib/payment-routing";
import { formatPrice, usePlanPrices } from "@/lib/pricing";
import { getPlatformPaymentOptions, createFedaPaySubscriptionCheckout, getQosPaySubscriptionOperators, startQosPaySubscriptionCollection, checkQosPaySubscriptionStatus, getPendingQosPaySubscription } from "@/lib/payments.functions";
import { getLiveMessageWallet, createLiveMessageCheckout, getPendingQosPayLivePurchase, checkQosPayLivePurchaseStatus } from "@/lib/live-messages.functions";
import { quoteDomain, purchaseDomain, getPendingQosPayDomainPurchase, checkQosPayDomainStatus } from "@/lib/domains.functions";

const searchSchema = z.object({
  purpose: z.enum(["subscription", "live_credits", "domain"]),
  plan: z.enum(["pro", "business"]).optional(),
  cycle: z.enum(["monthly", "yearly"]).optional(),
  quantity: z.coerce.number().int().min(1).max(1000000).optional(),
  domain: z.string().max(253).optional(),
  years: z.coerce.number().int().min(1).max(5).optional(),
});

export const Route = createFileRoute("/_authenticated/app/$slug/payment")({
  validateSearch: searchSchema,
  head: () => ({ meta: [{ title: "Paiement sécurisé — ElooGo" }, { name: "description", content: "Choisissez un moyen de paiement disponible pour votre pays." }] }),
  component: PaymentPage,
});

function PaymentPage() {
  const { tenant, can } = useTenant();
  const search = Route.useSearch();
  const isBenin = normalizePaymentCountry(String(tenant.country ?? "")) === "BJ";
  const availabilityPurpose = search.purpose === "subscription" ? "eloogo_subscription" : search.purpose === "live_credits" ? "eloogo_live_credits" : "eloogo_domain";
  const availabilityFn = useServerFn(getPlatformPaymentOptions);
  const qosOperatorsFn = useServerFn(getQosPaySubscriptionOperators);
  const fedaSubscriptionFn = useServerFn(createFedaPaySubscriptionCheckout);
  const qosSubscriptionFn = useServerFn(startQosPaySubscriptionCollection);
  const qosSubscriptionCheckFn = useServerFn(checkQosPaySubscriptionStatus);
  const qosSubscriptionRestoreFn = useServerFn(getPendingQosPaySubscription);
  const liveWalletFn = useServerFn(getLiveMessageWallet);
  const liveCheckoutFn = useServerFn(createLiveMessageCheckout);
  const liveRestoreFn = useServerFn(getPendingQosPayLivePurchase);
  const liveCheckFn = useServerFn(checkQosPayLivePurchaseStatus);
  const domainQuoteFn = useServerFn(quoteDomain);
  const domainBuyFn = useServerFn(purchaseDomain);
  const domainRestoreFn = useServerFn(getPendingQosPayDomainPurchase);
  const domainCheckFn = useServerFn(checkQosPayDomainStatus);
  const [provider, setProvider] = useState<"qospay" | "fedapay" | null>(null);
  const [operator, setOperator] = useState("");
  const [phone, setPhone] = useState("");
  const [years, setYears] = useState(search.years ?? 1);
  const [quantity, setQuantity] = useState(String(search.quantity ?? 100));
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState<string | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<"pending" | "failed" | "review_required">("pending");
  const [restoreDone, setRestoreDone] = useState(false);
  const idempotency = useRef<{ signature: string; key: string } | null>(null);

  const availability = useQuery({ queryKey: ["payment-center-availability", tenant.id, availabilityPurpose], queryFn: () => availabilityFn({ data: { tenantId: tenant.id, purpose: availabilityPurpose } }), staleTime: 15000 });
  const region = availability.data?.currency === "XOF" ? "africa" : "world";
  const prices = usePlanPrices();
  const wallet = useQuery({
    queryKey: ["payment-center-live-wallet", tenant.id],
    queryFn: () => liveWalletFn({ data: { tenantId: tenant.id } }),
    enabled: search.purpose === "live_credits",
  });
  const domainQuote = useQuery({
    queryKey: ["payment-center-domain-quote", tenant.id, search.domain],
    queryFn: () => domainQuoteFn({ data: { tenantId: tenant.id, domain: search.domain! } }),
    enabled: search.purpose === "domain" && Boolean(search.domain),
    retry: false,
  });
  const operators = useQuery({
    queryKey: ["payment-center-qospay-operators", tenant.id],
    queryFn: () => qosOperatorsFn({ data: { tenantId: tenant.id } }),
    enabled: Boolean(availability.data?.providers.some((item) => item.id === "qospay")),
  });

  const available = useMemo(() => (availability.data?.providers ?? []).map((item) => ({
    id: item.id,
    title: item.id === "qospay" ? "QosPay" : "FedaPay",
    detail: item.id === "qospay" ? "Mobile Money · opérateurs confirmés pour ce pays" : "Mobile Money · page de paiement sécurisée FedaPay",
    methods: item.methods,
  })), [availability.data]);

  const planPrice = search.purpose === "subscription"
    ? prices.data?.find((item) => item.plan_code === search.plan && item.region === region)
    : undefined;
  const liveUnit = wallet.data?.pricing.unit_price_fcfa ?? 25;
  const liveQuantity = Math.max(1, Math.min(1000000, Math.floor(Number(quantity) || 1)));
  const liveTotal = liveQuantity * liveUnit;
  const domainPrice = domainQuote.data?.status === "ok" ? domainQuote.data.price * years : null;
  const domainXof = domainQuote.data?.status === "ok" && domainPrice !== null
    ? Math.ceil((domainPrice * domainQuote.data.xofRate) / 100) * 100 : null;
  const amountLabel = search.purpose === "subscription"
    ? (planPrice ? formatPrice(Number(search.cycle === "yearly" ? planPrice.yearly : planPrice.monthly), planPrice.currency) : "—")
    : search.purpose === "live_credits" ? formatPrice(liveTotal, "XOF")
    : domainPrice === null ? "—" : formatPrice(domainPrice, "USD");

  useEffect(() => {
    if (!isBenin || reference || !availability.isFetched) { setRestoreDone(true); return; }
    let active = true;
    const restore = async () => {
      try {
        const pending = search.purpose === "subscription"
          ? await qosSubscriptionRestoreFn({ data: { tenantId: tenant.id } })
          : search.purpose === "live_credits"
            ? await liveRestoreFn({ data: { tenantId: tenant.id } })
            : search.domain ? await domainRestoreFn({ data: { tenantId: tenant.id, domain: search.domain } }) : null;
        if (active && pending) {
          setReference(pending.transRef);
          setPaymentStatus(pending.status);
        }
      } catch (error) {
        console.warn("Payment restoration deferred", error instanceof Error ? error.name : "unknown");
      } finally {
        if (active) setRestoreDone(true);
      }
    };
    void restore();
    return () => { active = false; };
  }, [tenant.id, isBenin, search.purpose, search.domain, reference, availability.isFetched]);

  useEffect(() => {
    if (!reference || paymentStatus !== "pending") return;
    let cancelled = false;
    let timer: number | undefined;
    const poll = async () => {
      try {
        const result = search.purpose === "subscription"
          ? await qosSubscriptionCheckFn({ data: { tenantId: tenant.id, transRef: reference } })
          : search.purpose === "live_credits"
            ? await liveCheckFn({ data: { tenantId: tenant.id, transRef: reference } })
            : await domainCheckFn({ data: { tenantId: tenant.id, domain: search.domain!, transRef: reference } });
        if (cancelled) return;
        if (result.status === "paid") {
          toast.success("Paiement confirmé.");
          if (search.purpose === "domain") window.location.assign("/app/" + tenant.slug + "/domains");
          else window.location.assign(search.purpose === "subscription" ? "/app/" + tenant.slug + "/billing" : "/app/" + tenant.slug + "/live-messages");
          return;
        }
        if (result.status === "failed") {
          setPaymentStatus("failed");
          idempotency.current = null;
          toast.error("Le paiement a échoué. Aucun achat n'a été confirmé.");
          return;
        }
        if (result.status === "review_required") {
          setPaymentStatus("review_required");
          toast.warning("Cette transaction nécessite une vérification. Ne relancez pas le paiement.");
          return;
        }
      } catch (error) {
        console.warn("Payment status check deferred", error instanceof Error ? error.name : "unknown");
      }
      if (!cancelled) timer = window.setTimeout(() => { void poll(); }, 10000);
    };
    timer = window.setTimeout(() => { void poll(); }, 5000);
    return () => { cancelled = true; if (timer !== undefined) window.clearTimeout(timer); };
  }, [reference, paymentStatus, tenant.id, tenant.slug, search.purpose, search.domain]);

  if (search.purpose === "subscription" && !can("billing.manage")) return <Forbidden />;
  if (search.purpose === "live_credits" && (tenant.sector !== "live_chat" || !can("billing.manage"))) return <Forbidden />;
  if (search.purpose === "domain" && !can("settings.manage")) return <Forbidden />;

  async function startPayment() {
    if (!provider) { toast.error("Choisissez un prestataire disponible."); return; }
    if (provider === "qospay" && (!operator || !phone.trim())) { toast.error("Sélectionnez votre opérateur et saisissez votre numéro Mobile Money."); return; }
    if (search.purpose === "subscription" && (!search.plan || !search.cycle || !planPrice)) { toast.error("Cette offre n'est pas disponible pour le pays et la devise de votre espace."); return; }
    if (search.purpose === "domain" && (!search.domain || domainQuote.data?.status !== "ok")) { toast.error("Le devis du domaine n'est plus disponible."); return; }
    if (search.purpose === "live_credits" && (!Number.isInteger(Number(quantity)) || Number(quantity) < 1 || Number(quantity) > 1000000)) { toast.error("Indiquez une quantité de crédits valide."); return; }
    if (reference && paymentStatus !== "failed") { toast.info("Une transaction est déjà en cours ou nécessite une vérification."); return; }
    setBusy(true);
    try {
      if (provider === "fedapay") {
        const result = search.purpose === "subscription"
          ? await fedaSubscriptionFn({ data: { tenantId: tenant.id, plan: search.plan!, cycle: search.cycle!, region, provider: "fedapay" } })
          : search.purpose === "live_credits"
            ? await liveCheckoutFn({ data: { tenantId: tenant.id, quantity: liveQuantity, provider: "fedapay" } })
            : await domainBuyFn({ data: { tenantId: tenant.id, domain: search.domain!, years, provider: "fedapay" } });
        if (result.status === "redirect") { window.location.assign(result.url); return; }
        toast.error("Ce prestataire n'est pas disponible pour cette opération.");
        return;
      }
      const signature = JSON.stringify([tenant.id, search.purpose, search.plan, search.cycle, search.domain, years, liveQuantity, operator, phone.replace(/\D/g, "")]);
      if (!idempotency.current || idempotency.current.signature !== signature) idempotency.current = { signature, key: crypto.randomUUID() };
      const data = search.purpose === "subscription"
        ? await qosSubscriptionFn({ data: { tenantId: tenant.id, plan: search.plan!, cycle: search.cycle!, region: "africa", operatorId: operator, msisdn: phone, idempotencyKey: idempotency.current.key } })
        : search.purpose === "live_credits"
          ? await liveCheckoutFn({ data: { tenantId: tenant.id, quantity: liveQuantity, provider: "qospay", operatorId: operator, msisdn: phone, idempotencyKey: idempotency.current.key } })
          : await domainBuyFn({ data: { tenantId: tenant.id, domain: search.domain!, years, provider: "qospay", operatorId: operator, msisdn: phone, idempotencyKey: idempotency.current.key } });
      if (data.status === "pending") {
        setReference(data.transRef);
        setPaymentStatus("pending");
        toast.info("Demande envoyée. Confirmez le paiement sur votre téléphone.");
      } else if (data.status === "paid") {
        toast.success("Ce paiement a déjà été confirmé.");
        window.location.assign(search.purpose === "domain" ? "/app/" + tenant.slug + "/domains" : search.purpose === "subscription" ? "/app/" + tenant.slug + "/billing" : "/app/" + tenant.slug + "/live-messages");
      } else if (data.status === "failed") {
        setPaymentStatus("failed");
        idempotency.current = null;
        toast.error("La tentative a échoué. Vous pouvez en effectuer une nouvelle.");
      } else if (data.status === "review_required") {
        setReference(data.transRef);
        setPaymentStatus("review_required");
        toast.warning("La transaction doit être vérifiée avant toute nouvelle tentative.");
      } else {
        toast.error("Le prestataire n'a pas pu démarrer ce paiement.");
      }
    } catch (error) {
      console.error("Unified payment checkout failed", error instanceof Error ? error.name : "unknown");
      const detail = error instanceof Error ? error.message : "";
      if (detail.includes("payment_email_required")) toast.error("Une adresse e-mail valide est nécessaire pour le paiement.");
      else if (detail.includes("payment_phone_required")) toast.error("Un numéro de téléphone valide est nécessaire pour ce paiement.");
      else toast.error("Impossible de démarrer le paiement. Aucun achat n'a été confirmé.");
    } finally {
      setBusy(false);
    }
  }

  const title = search.purpose === "subscription" ? "Souscription à votre abonnement"
    : search.purpose === "live_credits" ? "Acheter des crédits ElooGo Live" : "Acheter votre nom de domaine";
  const back = search.purpose === "subscription" ? "/app/" + tenant.slug + "/billing"
    : search.purpose === "live_credits" ? "/app/" + tenant.slug + "/live-messages" : "/app/" + tenant.slug + "/domains";

  return (
    <div className="mx-auto w-full max-w-5xl min-w-0 space-y-6 pb-8">
      <a href={back} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Retour</a>
      <header className="rounded-2xl border bg-card p-5 sm:p-7">
        <div className="flex items-center gap-3"><div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Lock className="h-5 w-5" /></div><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wider text-primary">Paiement sécurisé ElooGo</p><h1 className="mt-1 text-xl font-semibold sm:text-2xl">{title}</h1><p className="mt-1 text-sm text-muted-foreground">Les prestataires proposés sont déterminés selon le pays et les moyens actuellement autorisés.</p></div></div>
      </header>
      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          {search.purpose === "subscription" && <section className="rounded-2xl border bg-card p-5"><h2 className="font-semibold">Votre formule</h2><p className="mt-2 text-sm text-muted-foreground">{search.plan === "pro" ? "Plan Pro" : "Plan Business"} · {search.cycle === "yearly" ? "Facturation annuelle" : "Facturation mensuelle"}</p></section>}
          {search.purpose === "live_credits" && <section className="rounded-2xl border bg-card p-5"><label className="block text-sm font-medium" htmlFor="payment-quantity">Nombre de messages</label><Input id="payment-quantity" type="number" min="1" max="1000000" value={quantity} onChange={(event) => setQuantity(event.target.value)} className="mt-2" /></section>}
          {search.purpose === "domain" && <section className="rounded-2xl border bg-card p-5"><h2 className="font-semibold break-all">{search.domain ?? "Nom de domaine"}</h2><p className="mt-1 text-sm text-muted-foreground">Choisissez la durée d'enregistrement.</p><div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">{[1,2,3,4,5].map((year) => <button key={year} type="button" onClick={() => setYears(year)} className={`rounded-xl border p-3 text-center ${years === year ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "hover:border-foreground/30"}`}><span className="block text-lg font-semibold">{year}</span><span className="text-xs text-muted-foreground">an{year > 1 ? "s" : ""}</span></button>)}</div></section>}
          <section className="rounded-2xl border bg-card p-5">
            <h2 className="font-semibold">Moyen de paiement</h2>
            {availability.isLoading ? <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Recherche des moyens disponibles dans votre pays…</div>
            : available.length ? <div className="mt-4 grid gap-3 sm:grid-cols-2">{available.map((item) => <button key={item.id} type="button" onClick={() => setProvider(item.id)} className={`flex min-w-0 items-center gap-3 rounded-xl border p-4 text-left transition hover:border-primary ${provider === item.id ? "border-primary bg-primary/5 ring-2 ring-primary/20" : ""}`}><PaymentLogo method="mobile_money" className="h-10 w-12 shrink-0" /><span className="min-w-0 flex-1"><span className="block font-semibold">{item.title}</span><span className="mt-1 block text-xs text-muted-foreground">{item.detail}</span></span>{provider === item.id && <Check className="h-5 w-5 shrink-0 text-primary" />}</button>)}</div>
            : <div role="status" className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4"><p className="font-semibold">Aucun moyen de paiement disponible pour le moment</p><p className="mt-1 text-sm text-muted-foreground">Aucun prestataire n'a actuellement une connexion API validée et une autorisation de paiement active pour {tenant.country || "votre pays"}. Votre commande n'a pas été créée et aucun débit ne sera lancé. Contactez l'assistance ElooGo ou réessayez plus tard.</p></div>}
            {provider === "qospay" && <div className="mt-4 space-y-3 rounded-xl bg-muted/30 p-4"><label className="block space-y-1 text-sm"><span className="font-medium">Opérateur Mobile Money</span><select className="h-11 w-full rounded-lg border bg-background px-3" value={operator} onChange={(event) => setOperator(event.target.value)}><option value="">Choisir un opérateur</option>{(operators.data?.operators ?? []).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label><label className="block space-y-1 text-sm"><span className="font-medium">Numéro à débiter</span><Input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="01XXXXXXXX" inputMode="tel" autoComplete="tel" /></label><p className="text-xs text-muted-foreground">Votre numéro est transmis uniquement au prestataire pour initier le paiement.</p></div>}
            {reference && <div className="mt-4 rounded-xl border p-4 text-sm"><p className="font-semibold">{paymentStatus === "failed" ? "Paiement échoué" : paymentStatus === "review_required" ? "Vérification requise" : "Paiement en attente"}</p><p className="mt-1 break-all text-xs text-muted-foreground">Référence : {reference}</p><p className="mt-1 text-xs text-muted-foreground">{paymentStatus === "failed" ? "Vous pouvez démarrer une nouvelle tentative." : "Ne relancez pas le paiement tant que cette transaction n'a pas reçu de statut final."}</p></div>}
          </section>
        </div>
        <aside className="h-fit rounded-2xl border bg-card p-5 shadow-soft lg:sticky lg:top-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">Récapitulatif</p>
          <div className="mt-4 flex items-center justify-between gap-3 text-sm"><span className="text-muted-foreground">Pays</span><span className="font-medium">{availability.data?.countryName || tenant.country || "Non renseigné"}</span></div>
          {search.purpose === "domain" && <div className="mt-2 flex items-center justify-between gap-3 text-sm"><span className="text-muted-foreground">Durée</span><span>{years} an{years > 1 ? "s" : ""}</span></div>}
          {search.purpose === "live_credits" && <div className="mt-2 flex items-center justify-between gap-3 text-sm"><span className="text-muted-foreground">Quantité</span><span>{liveQuantity.toLocaleString("fr-FR")}</span></div>}
          <div className="mt-4 flex items-center justify-between gap-3 border-t pt-4"><span className="font-semibold">Total</span><span className="text-xl font-bold">{amountLabel}</span></div>
          {search.purpose === "domain" && domainXof !== null && <p className="mt-1 text-right text-xs text-muted-foreground">Environ {domainXof.toLocaleString("fr-FR")} FCFA</p>}
          <Button className="mt-5 w-full" size="lg" disabled={busy || availability.isLoading || !provider || available.length === 0 || (provider === "qospay" && (!operator || !phone.trim() || !restoreDone)) || (Boolean(reference) && paymentStatus !== "failed") || (search.purpose === "subscription" && !planPrice) || (search.purpose === "domain" && domainQuote.data?.status !== "ok")} onClick={startPayment}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CreditCard className="mr-2 h-4 w-4" />}Continuer vers le paiement</Button>
          <div className="mt-4 space-y-2 text-xs text-muted-foreground"><p className="flex gap-2"><ShieldCheck className="h-4 w-4 shrink-0 text-primary" />Paiement traité par le prestataire sélectionné.</p><p className="flex gap-2"><Lock className="h-4 w-4 shrink-0 text-primary" />ElooGo ne stocke jamais vos données bancaires.</p><p className="flex gap-2"><Smartphone className="h-4 w-4 shrink-0 text-primary" />La commande est validée uniquement après confirmation du paiement.</p></div>
        </aside>
      </div>
    </div>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { z } from "zod";
import { ArrowLeft, Check, CreditCard, Loader2, Lock, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useTenant } from "@/modules/tenant-context";
import { Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { PaymentLogo, PaymentNetworkMarks } from "@/components/payments/PaymentLogos";
import { paymentsConfigured, createAltCheckout, createSubscriptionCheckout } from "@/lib/payments.functions";
import { getQosPayOperators, createQosPayLiveMessageCheckout, checkQosPayPayment } from "@/lib/qospay.functions";
import { quoteDomain, purchaseDomain } from "@/lib/domains.functions";
import { createLiveMessageCheckout } from "@/lib/live-messages.functions";

const searchSchema = z.object({
  purpose: z.enum(["subscription", "domain", "live"]).default("subscription"),
  plan: z.enum(["pro", "business"]).optional(),
  cycle: z.enum(["monthly", "yearly"]).default("monthly"),
  region: z.enum(["africa", "europe", "north_america", "world"]).default("africa"),
  domain: z.string().max(253).optional(),
  years: z.coerce.number().int().min(1).max(5).default(1),
  quantity: z.coerce.number().int().min(1).max(1000000).optional(),
  qospay_ref: z.string().optional(),
});

export const Route = createFileRoute("/_authenticated/app/$slug/payment")({
  validateSearch: searchSchema,
  head: () => ({ meta: [{ title: "Paiement sécurisé — ElooGo" }, { name: "description", content: "Paiement ElooGo." }] }),
  component: PaymentPage,
});

const providers = [
  { id: "qospay", name: "QOSPAY", subtitle: "Paiement Mobile Money sécurisé", logo: "qospay" },
  { id: "fedapay", name: "FedaPay", subtitle: "Mobile Money et cartes bancaires", logo: "fedapay" },
  { id: "stripe", name: "Carte bancaire", subtitle: "Visa, Mastercard et cartes compatibles", logo: "card" },
  { id: "paypal", name: "PayPal", subtitle: "Compte PayPal ou carte compatible", logo: "paypal" },
] as const;

function qospayErrorMessage(error: unknown) {
  const code = error instanceof Error ? error.message : String(error ?? "");
  if (code.includes("qospay_invalid_msisdn")) return "Le numéro doit être saisi au format international, avec l’indicatif du pays.";
  if (code.includes("qospay_operator_not_available")) return "Cet opérateur n’est pas activé pour les collectes sur votre compte QOSPAY.";
  if (code.includes("qospay_intent_create_failed")) return "ElooGo n’a pas pu enregistrer la demande de paiement. Aucun paiement n’a été envoyé à QOSPAY.";
  if (code.includes("qospay_provider_error")) return "QOSPAY a rejeté la demande de paiement. Vérifiez le statut auprès du marchand avant de réessayer.";
  if (code.includes("qospay_auth_429")) return "Le service d’authentification QOSPAY limite temporairement les demandes (HTTP 429). ElooGo a interrompu cette tentative avant le lancement du paiement. Patientez quelques minutes ; si le blocage persiste, QOSPAY doit vérifier la limite d’authentification de votre compte marchand.";
  if (code.includes("qospay_auth_401_invalid_api_key")) return "QOSPAY refuse la clé API (401). La clé Client Key configurée ne correspond pas à une clé API active.";
  if (code.includes("qospay_auth_401_invalid_secret")) return "QOSPAY refuse le secret API (401). Le Client Secret configuré n’est pas le secret actuellement actif.";
  if (code.includes("qospay_auth_403_account_locked")) return "Le compte API QOSPAY est verrouillé (403). Attendez la fin du verrouillage avant tout nouvel essai.";
  if (code.includes("qospay_auth_403_account_inactive")) return "QOSPAY indique que le compte marchand est inactif (403). Le support QOSPAY doit le réactiver.";
  if (code.includes("qospay_auth_403_service_not_enabled")) return "Le service de paiement QOSPAY n’est pas activé pour ce compte (403). Demandez son activation au support.";
  if (code.includes("qospay_auth_403_ip_not_allowed")) return "QOSPAY bloque l’adresse IP source (403). Le support doit autoriser l’IP de sortie utilisée par ElooGo.";
  if (code.includes("qospay_auth_403")) return "QOSPAY refuse l’accès au compte marchand (403). Le support doit vérifier l’état du compte et les autorisations API.";
  if (code.includes("qospay_auth_401")) return "QOSPAY refuse les identifiants API (401). Vérifiez la Client Key et le Client Secret actifs.";
  if (code.includes("qospay_auth_network_error")) return "ElooGo ne parvient pas à joindre le service d’authentification QOSPAY. Aucun paiement n’a été lancé.";
  if (code.includes("qospay_route_not_configured")) return "QOSPAY a authentifié le marchand, mais aucune route de collecte active n’est configurée pour ce pays ou cet opérateur. QOSPAY doit activer la route côté marchand.";
  if (code.includes("qospay_ip_not_allowed")) return "QOSPAY bloque l’adresse IP source pour les collectes. Demandez au support QOSPAY de vérifier la liste blanche IP du service de collecte.";
  if (code.includes("qospay_service_not_enabled")) return "Le service de collecte Mobile Money n’est pas activé pour ce compte marchand QOSPAY.";
  if (code.includes("qospay_wallet_not_configured")) return "Aucun portefeuille marchand ou portefeuille dédié n’est configuré pour cette devise ou cet opérateur. QOSPAY doit provisionner le portefeuille.";
  if (code.includes("qospay_insufficient_merchant_balance")) return "Le solde du portefeuille marchand QOSPAY est insuffisant pour couvrir cette opération et ses frais.";
  if (code.includes("qospay_currency_not_supported")) return "La devise choisie n’est pas activée pour cet opérateur. Sélectionnez une devise proposée par QOSPAY ou demandez son activation.";
  if (code.includes("qospay_customer_identifier_invalid")) return "QOSPAY n’accepte pas ce numéro. Vérifiez le numéro Mobile Money au format international et l’opérateur sélectionné.";
  if (code.includes("qospay_amount_or_limit_invalid")) return "Le montant ne respecte pas les limites de QOSPAY pour cet opérateur. Vérifiez le minimum, le maximum et les plafonds du marchand.";
  if (code.includes("qospay_provider_invocation_failed")) return "QOSPAY a rejeté l’appel au réseau Mobile Money après traitement initial. Ne relancez pas immédiatement : le statut doit être vérifié auprès de QOSPAY.";
  if (code.includes("qospay_provider_unavailable")) return "Le service de paiement QOSPAY est temporairement indisponible. Réessayez plus tard après vérification du statut.";
  if (code.includes("qospay_provider_http_")) return "QOSPAY a refusé la demande de collecte. Le code technique est " + code + ". Transmettez ce code au support QOSPAY.";
  return "Connexion QOSPAY impossible. Vérifiez l’état du compte marchand et ses identifiants API.";
}

function PaymentPage() {
  const { tenant, can } = useTenant();
  const params = Route.useSearch();
  const cfg = useServerFn(paymentsConfigured);
  const alt = useServerFn(createAltCheckout);
  const stripeSubscription = useServerFn(createSubscriptionCheckout);
  const quote = useServerFn(quoteDomain);
  const buyDomain = useServerFn(purchaseDomain);
  const buyLive = useServerFn(createLiveMessageCheckout);
  const getOperators = useServerFn(getQosPayOperators);
  const buyLiveQos = useServerFn(createQosPayLiveMessageCheckout);
  const checkQos = useServerFn(checkQosPayPayment);
  const config = useQuery({ queryKey: ["payment-page-config"], queryFn: () => cfg(), staleTime: 30_000 });
  const operatorsQuery = useQuery({ queryKey: ["qospay-operators"], queryFn: () => getOperators(), enabled: Boolean(config.data?.qospay), staleTime: 60_000 });
  const domainQuote = useQuery({
    queryKey: ["payment-page-domain", tenant.id, params.domain],
    queryFn: () => quote({ data: { tenantId: tenant.id, domain: params.domain! } }),
    enabled: params.purpose === "domain" && Boolean(params.domain),
    retry: false,
  });
  const [selected, setSelected] = useState<"stripe" | "paypal" | "fedapay" | "qospay">("qospay");
  const [qosCountryCode, setQosCountryCode] = useState("BJ");
  const [qosOperatorId, setQosOperatorId] = useState("");
  const [qosPhone, setQosPhone] = useState("");
  const [qosRef, setQosRef] = useState<string | null>(params.qospay_ref ?? null);
  const [qosInstructions, setQosInstructions] = useState<Record<string, string> | null>(null);
  const qosStatus = useQuery({ queryKey: ["qospay-status", qosRef], queryFn: () => checkQos({ data: { transRef: qosRef! } }), enabled: Boolean(qosRef), refetchInterval: (query) => ["successful", "failed", "reversal_review_required", "unknown"].includes(String(query.state.data?.status)) ? false : 5000 });
  useEffect(() => {
    if (qosStatus.data?.status === "successful") {
      toast.success("Paiement confirmé.");
      const destination = params.purpose === "live"
        ? `/app/${tenant.slug}/live-messages`
        : params.purpose === "domain"
          ? `/app/${tenant.slug}/domains_`
          : `/app/${tenant.slug}/billing`;
      window.location.assign(destination);
    }
  }, [qosStatus.data?.status, params.purpose, tenant.slug]);
  const [busy, setBusy] = useState(false);
  if (!can("billing.manage") && !can("settings.manage")) return <Forbidden />;

  const ready: Record<string, boolean> = {
    fedapay: Boolean(config.data?.fedapay && params.region === "africa"),
    qospay: Boolean(config.data?.qospay && params.region === "africa"),
    stripe: Boolean(config.data?.stripe && params.purpose !== "live"),
    paypal: Boolean(config.data?.paypal && params.purpose !== "live"),
  };
  const availableProviders = providers.filter((provider) => ready[provider.id]);
  const activeProvider = availableProviders.find((provider) => provider.id === selected) ?? availableProviders[0];
  const totalLabel = params.purpose === "domain"
    ? domainQuote.data?.status === "ok" ? `${(domainQuote.data.price * params.years).toFixed(2)} USD` : "—"
    : params.purpose === "live" ? `${(params.quantity ?? 0).toLocaleString("fr-FR")} messages`
    : `ElooGo ${params.plan ?? "Pro"} · ${params.cycle === "yearly" ? "Annuel" : "Mensuel"}`;

  const qosCountries = operatorsQuery.data?.countries ?? [];
  const selectedQosCountry = qosCountries.find((country) => country.countryCode === qosCountryCode)
    ?? qosCountries.find((country) => country.countryCode === "BJ")
    ?? qosCountries[0];
  const qosOperators = selectedQosCountry?.operators ?? [];
  const currentQosOperator = qosOperators.find((operator) => operator.operatorId === qosOperatorId) ?? qosOperators[0];
  async function startPayment() {
    if (!activeProvider) return toast.error("Aucun moyen de paiement disponible.");
    if (activeProvider.id === "qospay") {
      if (!currentQosOperator) return toast.error("Aucun opérateur de collecte compatible n’est disponible pour ce pays.");
      const normalizedPhone = qosPhone.replace(/[\\s()+.-]/g, "");
      if (!/^[0-9]{6,24}$/.test(normalizedPhone)) return toast.error("Saisissez le numéro Mobile Money au format international, avec l’indicatif du pays (ex. +229…).");
    }
    setBusy(true);
    try {
      let result: { status: string; url?: string; transRef?: string; continuationUrl?: string | null; paymentInstructions?: Record<string, string> };
      if (params.purpose === "subscription") {
        if (!params.plan) throw new Error("missing_plan");
        const base = { tenantId: tenant.id, plan: params.plan, cycle: params.cycle, region: params.region };
        result = activeProvider.id === "stripe"
          ? await stripeSubscription({ data: base })
          : await alt({ data: {
              ...base,
              provider: activeProvider.id,
              ...(activeProvider.id === "qospay" ? {
                countryCode: selectedQosCountry?.countryCode ?? qosCountryCode,
                operatorId: qosOperatorId || currentQosOperator?.operatorId,
                currencyCode: selectedQosCountry?.currencies.find((currency) => currency === "XOF") ?? "XOF",
                msisdn: qosPhone,
              } : {}),
            } });
      } else if (params.purpose === "domain") {
        if (!params.domain) throw new Error("missing_domain");
        result = await buyDomain({ data: { tenantId: tenant.id, domain: params.domain, years: params.years, provider: activeProvider.id, ...(activeProvider.id === "qospay" ? { countryCode: selectedQosCountry?.countryCode ?? qosCountryCode, operatorId: qosOperatorId || currentQosOperator?.operatorId || "", currencyCode: "XOF", msisdn: qosPhone } : {}) } });
      } else {
        if (!params.quantity) throw new Error("missing_quantity");
        if (activeProvider.id === "qospay") {
          result = await buyLiveQos({ data: {
            tenantId: tenant.id,
            quantity: params.quantity,
            countryCode: selectedQosCountry?.countryCode ?? qosCountryCode,
            operatorId: qosOperatorId || currentQosOperator?.operatorId || "",
            currencyCode: "XOF",
            msisdn: qosPhone,
          } });
        } else if (activeProvider.id === "fedapay") {
          result = await buyLive({ data: { tenantId: tenant.id, quantity: params.quantity } });
        } else {
          throw new Error("provider_not_supported_for_live");
        }
      }
      if (result.status === "pending" && result.transRef) {
        setQosRef(result.transRef);
        const currentUrl = new URL(window.location.href);
        currentUrl.searchParams.set("qospay_ref", result.transRef);
        window.history.replaceState({}, "", currentUrl);
        if (result.continuationUrl) { window.location.assign(result.continuationUrl); return; }
        toast.info("Demande envoyée. Validez le paiement sur votre téléphone.");
        return;
      }
      if (result.status === "redirect" && result.url) { window.location.assign(result.url); return; }
      toast.error("Le paiement n'est pas disponible pour cette opération.");
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";
      if (detail.includes("qospay_operator_and_phone_required")) toast.error("Sélectionnez un opérateur et saisissez votre numéro de paiement.");
      else if (detail.includes("payment_phone_required")) toast.error("Ajoutez un numéro de téléphone valide aux coordonnées de votre espace.");
      else if (detail.includes("payment_email_required")) toast.error("Une adresse e-mail valide est nécessaire pour ce paiement.");
      else if (detail.startsWith("qospay_auth_")) toast.error(qospayErrorMessage(detail));
      else toast.error("Impossible de démarrer le paiement. Aucun montant n'a été débité.");
    } finally { setBusy(false); }
  }

  return (
    <main className="min-h-[100svh] w-full overflow-x-clip bg-background px-4 py-5 text-foreground [padding-bottom:calc(1.25rem+env(safe-area-inset-bottom))] sm:px-8 sm:py-8">
      <div className="mx-auto flex min-h-[calc(100svh-4rem)] w-full max-w-4xl flex-col">
        <div className="flex items-center justify-between">
          <Link to="/app/$slug/billing" params={{ slug: tenant.slug }} className="inline-flex min-h-10 items-center gap-2 rounded-full px-2 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Retour
          </Link>
          <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><ShieldCheck className="h-4 w-4 text-emerald-600" /> Paiement sécurisé</div>
        </div>

        <div className="mx-auto my-auto grid w-full gap-6 py-6 md:grid-cols-[minmax(0,1fr)_280px] md:items-start md:gap-10">
          <section className="min-w-0">
            <div className="mb-6 flex items-center gap-3">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><CreditCard className="h-6 w-6" /></span>
              <div className="min-w-0"><p className="text-xs font-semibold tracking-wide text-primary">ELOOGO</p><h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Moyen de paiement</h1></div>
            </div>

            {config.isLoading ? <div className="rounded-2xl border p-6 text-sm text-muted-foreground">Chargement…</div> : availableProviders.length === 0 ? (
              <div className="rounded-2xl border bg-card p-6 text-center">
                <p className="font-semibold">Paiement indisponible</p>
                <p className="mt-1 text-sm text-muted-foreground">Aucun moyen de paiement n’est activé pour cette opération.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {availableProviders.map((provider) => {
                  const active = activeProvider?.id === provider.id;
                  return <button key={provider.id} type="button" aria-pressed={active} onClick={() => setSelected(provider.id)} className={`flex min-h-[76px] w-full min-w-0 items-center gap-4 rounded-2xl border bg-card p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${active ? "border-primary ring-2 ring-primary/15" : "hover:border-foreground/30"}`}>
                    <PaymentLogo method={provider.logo} className="h-11 w-16 shrink-0" />
                    <span className="min-w-0 flex-1"><span className="block font-semibold">{provider.name}</span><span className="mt-0.5 block text-xs text-muted-foreground">{provider.subtitle}</span></span>
                    <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${active ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40"}`}>{active && <Check className="h-3 w-3" />}</span>
                  </button>;
                })}
              </div>
            )}

            {activeProvider?.id === "qospay" && (
              <div className="mt-5 space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
                <p className="text-xs font-semibold text-muted-foreground">PAIEMENT QOSPAY</p>
                {operatorsQuery.isLoading ? <p className="text-sm text-muted-foreground">Chargement des opérateurs…</p> : operatorsQuery.isError ? <p role="alert" className="text-sm text-destructive">{qospayErrorMessage(operatorsQuery.error)}</p> : qosCountries.length === 0 ? <p className="text-sm text-destructive">Aucun opérateur QOSPAY disponible pour ce compte.</p> : <>
                  <label className="block text-sm font-medium">Pays</label>
                  <select className="h-11 w-full rounded-lg border bg-background px-3 text-sm" value={selectedQosCountry?.countryCode ?? ""} onChange={(e) => { setQosCountryCode(e.target.value); setQosOperatorId(""); }} >{qosCountries.map((country) => <option key={country.countryCode} value={country.countryCode}>{country.name}</option>)}</select>
                  <label className="block text-sm font-medium">Opérateur</label>
                  <select className="h-11 w-full rounded-lg border bg-background px-3 text-sm" value={currentQosOperator?.operatorId ?? ""} onChange={(e) => setQosOperatorId(e.target.value)}>{qosOperators.map((operator) => <option key={operator.operatorId} value={operator.operatorId}>{operator.description}</option>)}</select>
                  <label className="block text-sm font-medium">Numéro de paiement</label>
                  <input className="h-11 w-full rounded-lg border bg-background px-3 text-sm" type="tel" autoComplete="tel" placeholder="+229 XX XX XX XX" value={qosPhone} onChange={(e) => setQosPhone(e.target.value)} />
                  <p className="text-xs text-muted-foreground">Saisissez le numéro associé au compte Mobile Money à débiter. Il n’est pas repris automatiquement de votre profil.</p>
                </>}
                {qosRef && <div className="space-y-2 rounded-xl bg-muted/50 p-3 text-sm">
                  <p className="font-medium">Confirmation du paiement</p>
                  <p className="text-muted-foreground">Référence : {qosRef}</p>
                  {(qosInstructions ?? qosStatus.data?.paymentInstructions) && Object.entries((qosInstructions ?? qosStatus.data?.paymentInstructions)!).map(([key, value]) => <p key={key} className="break-words"><span className="font-medium">{({ bank_name: "Banque", account_number: "Numéro de compte", account_name: "Nom du bénéficiaire", amountToPay: "Montant à payer", currency: "Devise", status: "Statut", reference: "Référence prestataire", instructions: "Instructions", payment_instructions: "Instructions", message: "Message" } as Record<string, string>)[key] ?? key} :</span> {value}</p>)}
                  <p className="text-muted-foreground">{qosStatus.data?.status === "failed" ? "Le paiement a échoué." : qosStatus.data?.status === "reversal_review_required" ? "Vérification requise par QOSPAY. Ne relancez pas ce paiement." : qosStatus.data?.status === "successful" ? "Paiement confirmé." : "Validez la demande sur votre téléphone ou suivez les instructions ci-dessus. Vérification automatique en cours."}</p>
                </div>}
              </div>
            )}
            {activeProvider?.id === "fedapay" && (
              <div className="mt-5 rounded-2xl border bg-card p-4 sm:p-5">
                <p className="mb-3 text-xs font-semibold text-muted-foreground">RÉSEAUX DE PAIEMENT MOBILE</p>
                <PaymentNetworkMarks />
                <p className="mt-3 text-[11px] leading-4 text-muted-foreground">Les réseaux proposés dépendent du pays et de leur disponibilité auprès du prestataire.</p>
              </div>
            )}
          </section>

          <aside className="h-fit rounded-2xl border bg-card p-5 shadow-sm md:sticky md:top-8">
            <p className="text-xs font-semibold text-muted-foreground">RÉCAPITULATIF</p>
            <h2 className="mt-2 break-words text-lg font-semibold">{totalLabel}</h2>
            {params.purpose === "domain" && domainQuote.data?.status !== "ok" && <p className="mt-2 text-xs text-muted-foreground">{domainQuote.isLoading ? "Vérification du domaine…" : "Domaine indisponible ou tarif non vérifié."}</p>}
            <div className="my-5 border-t" />
            <div className="flex items-center justify-between gap-3 text-sm"><span className="text-muted-foreground">Paiement</span><span className="font-semibold">{activeProvider?.name ?? "—"}</span></div>
            <Button className="mt-5 min-h-12 w-full" size="lg" disabled={busy || !activeProvider || (params.purpose === "domain" && domainQuote.data?.status !== "ok") || (activeProvider?.id === "qospay" && (!currentQosOperator || !qosPhone.trim() || operatorsQuery.isLoading || ["pending", "reversal_review_required"].includes(String(qosStatus.data?.status))))} onClick={startPayment}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Lock className="mr-2 h-4 w-4" />} Payer
            </Button>
            <p className="mt-3 text-center text-[11px] text-muted-foreground">Confirmation sécurisée par le prestataire</p>
          </aside>
        </div>
        <div className="pt-2 text-center text-[11px] text-muted-foreground">© ElooGo</div>
      </div>
    </main>
  );
}

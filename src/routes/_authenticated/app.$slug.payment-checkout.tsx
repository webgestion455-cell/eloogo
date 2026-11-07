import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { z } from "zod";
import { ArrowLeft, CheckCircle2, LockKeyhole, ShieldCheck, Loader2, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { useTenant } from "@/modules/tenant-context";
import { Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { PaymentBrandLogo } from "@/components/payments/PaymentNetworkLogos";
import { paymentsConfigured, createAltCheckout } from "@/lib/payments.functions";
import { quoteDomain, purchaseDomain } from "@/lib/domains.functions";
import { getLiveMessageWallet, createLiveMessageCheckout } from "@/lib/live-messages.functions";
import { getFedaPayCountryMethods } from "@/lib/fedapay-methods";
import { flag } from "@/lib/countries";
import { usePlanPrices } from "@/lib/pricing";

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
  head: () => ({ meta: [{ title: "Paiement sécurisé — ElooGo" }, { name: "description", content: "Payez en toute sécurité avec FedaPay et les moyens Mobile Money disponibles dans votre pays." }] }),
  component: UnifiedPaymentCheckout,
});

function UnifiedPaymentCheckout() {
  const { tenant, can } = useTenant();
  const search = Route.useSearch();
  const cfgFn = useServerFn(paymentsConfigured);
  const quoteFn = useServerFn(quoteDomain);
  const domainBuyFn = useServerFn(purchaseDomain);
  const subscriptionFn = useServerFn(createAltCheckout);
  const liveWalletFn = useServerFn(getLiveMessageWallet);
  const liveBuyFn = useServerFn(createLiveMessageCheckout);
  const [busy, setBusy] = useState(false);
  const [years, setYears] = useState(search.years ?? 1);

  const cfg = useQuery({ queryKey: ["central-payment-config"], queryFn: () => cfgFn(), staleTime: 60000, retry: 1 });
  const domainQuote = useQuery({
    queryKey: ["central-domain-quote", tenant.id, search.domain, years],
    queryFn: () => quoteFn({ data: { tenantId: tenant.id, domain: search.domain!, years } }),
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

  const countryMethods = getFedaPayCountryMethods(tenant.country, tenant.phone);
  const config = cfg.data;
  const priceRow = prices.data?.find((item) => item.plan_code === search.plan && item.region === search.region);
  const subscriptionAmount = priceRow ? Number(search.cycle === "yearly" ? priceRow.yearly : priceRow.monthly) : null;
  const domainAmountXof = domainQuote.data?.status === "ok" ? domainQuote.data.priceXof : null;
  const liveQuantity = search.quantity ?? 100;
  const liveUnit = wallet.data?.pricing.unit_price_fcfa ?? 25;
  const amount = search.type === "subscription" ? subscriptionAmount : search.type === "domain" ? domainAmountXof : liveQuantity * liveUnit;
  const currency = search.type === "subscription" ? priceRow?.currency ?? "XOF" : "XOF";
  const subscriptionRegionSupported = search.type !== "subscription"
    || (search.region === "africa" && currency.toUpperCase() === "XOF");
  const countrySupported = Boolean(countryMethods?.networks.length);
  const fedapayAvailable = Boolean(config?.fedapay && config.visible.mobile_money && countrySupported && subscriptionRegionSupported);
  const description = search.type === "subscription"
    ? `Offre ${search.plan === "business" ? "Business" : "Pro"} · ${search.cycle === "yearly" ? "Facturation annuelle" : "Facturation mensuelle"}`
    : search.type === "domain" ? search.domain : `${liveQuantity.toLocaleString("fr-FR")} messages prépayés`;
  const amountLabel = amount == null
    ? "—"
    : `${Math.round(amount).toLocaleString("fr-FR")} FCFA`;

  async function payNow() {
    if (!fedapayAvailable || amount == null || busy) return;
    setBusy(true);
    try {
      let result: { status: string; url?: string; message?: string };
      if (search.type === "subscription") {
        result = await subscriptionFn({
          data: {
            tenantId: tenant.id,
            plan: search.plan!,
            cycle: search.cycle!,
            region: search.region!,
            provider: "fedapay",
          },
        });
      } else if (search.type === "domain") {
        result = await domainBuyFn({
          data: { tenantId: tenant.id, domain: search.domain!, years, provider: "fedapay" },
        });
      } else {
        result = await liveBuyFn({
          data: { tenantId: tenant.id, quantity: liveQuantity, provider: "fedapay" },
        });
      }

      if (result.status === "redirect" && result.url?.startsWith("https://")) {
        window.location.assign(result.url);
        return;
      }
      if (result.status === "not_configured" || result.status === "provider_not_configured") {
        toast.error("FedaPay n'est pas encore configuré pour cette opération.");
      } else if (result.status === "unavailable") {
        toast.error("Ce domaine n'est plus disponible. Actualisez le devis puis réessayez.");
      } else {
        toast.error("Le paiement n'a pas pu être initialisé. Aucun règlement n'a été confirmé.");
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";
      const messages: Record<string, string> = {
        payment_phone_required: "Ajoutez un numéro Mobile Money valide au profil de cet espace.",
        payment_email_required: "Une adresse e-mail valide est nécessaire pour ce paiement.",
        invalid_plan: "Cette offre n'est plus disponible au tarif demandé.",
        invalid_payment_region: "FedaPay accepte ce paiement uniquement en FCFA pour les offres de la région Afrique.",
        unsupported_payment_country: "FedaPay ne prend pas en charge les paiements Mobile Money dans le pays indiqué pour cet espace.",
        unavailable: "Ce domaine n'est plus disponible.",
        forbidden: "Vous ne disposez pas des droits nécessaires pour cette opération.",
        payment_provider_unavailable: "FedaPay est temporairement inaccessible. Réessayez dans quelques instants.",
        payment_provider_error: "FedaPay n'a pas pu initialiser la transaction. Aucun paiement n'a été confirmé.",
      };
      toast.error(messages[detail] ?? "Impossible d'initialiser le paiement. Aucun paiement n'a été confirmé.");
    } finally {
      setBusy(false);
    }
  }

  const quoteLoading = search.type === "domain" && (domainQuote.isLoading || (!domainQuote.data && !domainQuote.isError));
  const amountLoading = search.type === "subscription" ? prices.isLoading : search.type === "live" ? wallet.isLoading || wallet.isError : quoteLoading;

  return (
    <main className="mx-auto w-full max-w-5xl px-3 pb-8 pt-2 sm:px-5 sm:pb-10 md:px-6">
      <Link to="/app/$slug" params={{ slug: tenant.slug }} className="inline-flex items-center gap-2 text-sm text-muted-foreground transition hover:text-foreground">
        <ArrowLeft className="h-4 w-4" />Retour à l'espace
      </Link>

      <div className="mt-3 overflow-hidden rounded-2xl border bg-card shadow-soft sm:mt-5 sm:rounded-3xl">
        <header className="border-b bg-gradient-to-br from-pink/10 via-background to-background px-4 py-5 sm:px-7 sm:py-7">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-pink/15 text-pink">
              <LockKeyhole className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[.14em] text-pink sm:text-xs">ElooGo · Paiement sécurisé</p>
              <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl md:text-3xl">Finaliser votre paiement</h1>
              <p className="mt-1 text-xs text-muted-foreground sm:text-sm">Une seule étape sur ElooGo, puis redirection vers le paiement sécurisé FedaPay.</p>
            </div>
          </div>
        </header>

        <div className="grid min-w-0 gap-0 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section className="min-w-0 space-y-5 p-4 sm:p-6 md:p-8">
            <div>
              <h2 className="text-base font-semibold">Moyen de paiement</h2>
              <p className="mt-1 text-sm text-muted-foreground">Mobile Money avec FedaPay</p>
            </div>

            <div className={`rounded-2xl border-2 p-4 transition sm:p-5 ${fedapayAvailable ? "border-pink bg-pink/[0.035]" : "border-border bg-muted/20"}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white p-1.5 shadow-sm">
                    <PaymentBrandLogo brand="fedapay" className="h-8 w-10" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold">FedaPay</p>
                    <p className="text-xs text-muted-foreground">Paiement Mobile Money sécurisé</p>
                  </div>
                </div>
                {fedapayAvailable
                  ? <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />Disponible</span>
                  : <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">Indisponible</span>}
              </div>

              <div className="mt-5 border-t pt-4">
                {countryMethods ? <>
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <span className="text-lg">{flag(countryMethods.code)}</span>
                    Réseaux Mobile Money au {countryMethods.label}
                  </div>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    Ces réseaux sont ceux documentés par FedaPay pour ce pays. Vous choisirez votre opérateur sur la page FedaPay après avoir continué.
                  </p>
                  <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {countryMethods.networks.map((network) => <div key={network} className="flex min-h-[76px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border bg-white px-2 py-2">
                      <PaymentBrandLogo brand={network} className="h-8 w-24 max-w-full" />
                    </div>)}
                  </div>
                </> : <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
                  Le pays de cet espace n'est pas reconnu parmi les pays actuellement pris en charge par FedaPay. Vérifiez le pays et le numéro de téléphone dans les paramètres de l'espace.
                </div>}
              </div>
            </div>

            {search.type === "domain" && domainQuote.isError && <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">Le devis du domaine n'a pas pu être vérifié. Revenez à la page Domaines et relancez la recherche.</div>}
            {search.type === "domain" && domainQuote.data && domainQuote.data.status !== "ok" && <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">{domainQuote.data.status === "unavailable" ? "Ce domaine n'est plus disponible à l'enregistrement." : "Le devis de ce domaine n'est pas disponible. Revenez à la page Domaines et relancez la recherche."}</div>}
            {search.type === "subscription" && prices.isError && <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">Impossible de vérifier le tarif de cette offre pour le moment.</div>}
            {search.type === "subscription" && prices.data && !priceRow && <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">Aucun tarif n'est configuré pour cette offre et cette région.</div>}
            {search.type === "live" && wallet.isError && <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">Impossible de vérifier le tarif des crédits Live. Réessayez dans quelques instants.</div>}
            {cfg.isError && <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">Impossible de vérifier la configuration de paiement. Aucun paiement ne sera lancé tant que la disponibilité de FedaPay n'est pas confirmée.</div>}
            {cfg.isLoading ? <Loading /> : cfg.isError ? null : !config?.fedapay || !config.visible.mobile_money
              ? <div role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">Le paiement Mobile Money FedaPay est temporairement désactivé par l'administration.</div>
              : !subscriptionRegionSupported
                ? <div role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">FedaPay est disponible pour les offres facturées en FCFA dans la région Afrique. Cette offre est dans une autre devise ou région.</div>
                : null}

            <div className="flex items-start gap-2 rounded-xl bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              <span>Après avoir continué, vous serez redirigé vers FedaPay pour choisir le réseau compatible et confirmer le paiement. ElooGo ne demande jamais votre code secret Mobile Money. L'abonnement, le domaine ou les crédits ne seront activés qu'après confirmation vérifiée du paiement.</span>
            </div>
          </section>

          <aside className="min-w-0 border-t bg-muted/20 p-4 sm:p-6 md:p-8 lg:border-l lg:border-t-0">
            <h2 className="font-semibold">Récapitulatif</h2>
            <p className="mt-3 break-all rounded-xl bg-background p-3 text-sm font-medium [overflow-wrap:anywhere]">{description}</p>
            {search.type === "domain" && <div className="mt-4">
              <p className="text-xs text-muted-foreground">Durée d'enregistrement</p>
              <div className="mt-2 grid grid-cols-5 gap-1">
                {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" onClick={() => setYears(n)} className={`rounded-lg border py-2 text-sm transition ${years === n ? "border-pink bg-pink/10 font-semibold" : "bg-background hover:bg-muted"}`}>
                  {n} an{n > 1 ? "s" : ""}
                </button>)}
              </div>
            </div>}
            <dl className="mt-5 space-y-3 border-t pt-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <dt className="text-muted-foreground">Sous-total</dt>
                <dd className="max-w-full break-words text-right font-medium tabular-nums">{amountLoading ? "Calcul…" : amountLabel}</dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                <dt className="font-semibold">Total à payer</dt>
                <dd className="max-w-full break-words text-right text-lg font-bold tabular-nums">{amountLoading ? "Calcul…" : amountLabel}</dd>
              </div>
            </dl>
            <Button className="mt-6 w-full rounded-full" size="lg" disabled={busy || cfg.isLoading || !fedapayAvailable || amount == null || amountLoading || domainQuote.isError || wallet.isError || prices.isError} onClick={payNow}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Smartphone className="mr-2 h-4 w-4" />}
              {busy ? "Préparation du paiement…" : "Continuer vers FedaPay"}
            </Button>
            <p className="mt-3 flex items-center justify-center gap-2 text-center text-[11px] text-muted-foreground">
              <LockKeyhole className="h-3.5 w-3.5" />Connexion sécurisée · FedaPay
            </p>
            <div className="mt-5 flex justify-center border-t pt-4">
              <PaymentBrandLogo brand="fedapay" className="h-9 w-28" />
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}

function Loading() {
  return <div className="grid min-h-24 place-items-center rounded-xl border p-5 text-sm text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />Chargement de la configuration de paiement…</div>;
}

function InvalidCheckout() {
  return <div className="mx-auto max-w-xl rounded-2xl border bg-card p-8 text-center">
    <h1 className="text-lg font-semibold">Lien de paiement incomplet</h1>
    <p className="mt-2 text-sm text-muted-foreground">Retournez à votre espace et relancez l'opération.</p>
  </div>;
}

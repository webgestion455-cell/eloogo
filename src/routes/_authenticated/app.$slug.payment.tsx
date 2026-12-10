import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { z } from "zod";
import { ArrowLeft, Check, CreditCard, Loader2, Lock, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useTenant } from "@/modules/tenant-context";
import { Button } from "@/components/ui/button";
import { PaymentLogo, PaymentNetworkMarks } from "@/components/payments/PaymentLogos";
import { paymentsConfigured, createAltCheckout } from "@/lib/payments.functions";
import { quoteDomain, purchaseDomain } from "@/lib/domains.functions";
import { createLiveMessageCheckout } from "@/lib/live-messages.functions";

const searchSchema = z.object({
  purpose: z.enum(["subscription", "domain", "live"]).default("subscription"),
  plan: z.enum(["pro", "business"]).optional(),
  cycle: z.enum(["monthly", "yearly"]).default("monthly"),
  region: z.enum(["africa", "europe", "north_america", "world"]).default("africa"),
  provider: z.enum(["paypal", "fedapay"]).optional(),
  domain: z.string().max(253).optional(),
  years: z.coerce.number().int().min(1).max(5).default(1),
  quantity: z.coerce.number().int().min(1).max(1000000).optional(),
});

export const Route = createFileRoute("/_authenticated/app/$slug/payment")({
  validateSearch: searchSchema,
  head: () => ({ meta: [{ title: "Paiement sécurisé — ElooGo" }, { name: "description", content: "Paiement ElooGo." }] }),
  component: PaymentPage,
});

const providers = [
  { id: "fedapay", name: "FedaPay", subtitle: "Mobile Money et cartes bancaires", logo: "fedapay" },
  { id: "paypal", name: "PayPal", subtitle: "Compte PayPal ou carte compatible", logo: "paypal" },
] as const;

function PaymentPage() {
  const { tenant } = useTenant();
  const params = Route.useSearch();
  const cfg = useServerFn(paymentsConfigured);
  const alt = useServerFn(createAltCheckout);
  const quote = useServerFn(quoteDomain);
  const buyDomain = useServerFn(purchaseDomain);
  const buyLive = useServerFn(createLiveMessageCheckout);
  const config = useQuery({ queryKey: ["payment-page-config"], queryFn: () => cfg(), staleTime: 30_000 });
  const domainQuote = useQuery({
    queryKey: ["payment-page-domain", tenant.id, params.domain],
    queryFn: () => quote({ data: { tenantId: tenant.id, domain: params.domain! } }),
    enabled: params.purpose === "domain" && Boolean(params.domain),
    retry: false,
  });
  const [selected, setSelected] = useState<"paypal" | "fedapay">(params.provider ?? "fedapay");
  const [busy, setBusy] = useState(false);

  const ready: Record<string, boolean> = {
    fedapay: Boolean(config.data?.fedapay && params.region === "africa"),
    paypal: Boolean(config.data?.paypal && params.purpose !== "live"),
  };
  const availableProviders = providers.filter((provider) => ready[provider.id]);
  const activeProvider = availableProviders.find((provider) => provider.id === selected) ?? availableProviders[0];
  const totalLabel = params.purpose === "domain"
    ? domainQuote.data?.status === "ok" ? `${(domainQuote.data.price * params.years).toFixed(2)} USD` : "—"
    : params.purpose === "live" ? `${(params.quantity ?? 0).toLocaleString("fr-FR")} messages`
    : `ElooGo ${params.plan ?? "Pro"} · ${params.cycle === "yearly" ? "Annuel" : "Mensuel"}`;

  async function startPayment() {
    if (!activeProvider) return toast.error("Aucun moyen de paiement disponible.");
    setBusy(true);
    try {
      let result: { status: string; url?: string };
      if (params.purpose === "subscription") {
        if (!params.plan) throw new Error("missing_plan");
        const base = { tenantId: tenant.id, plan: params.plan, cycle: params.cycle, region: params.region };
        if (activeProvider.id !== "paypal" && activeProvider.id !== "fedapay") throw new Error("provider_not_supported");
        result = await alt({ data: { ...base, provider: activeProvider.id } });
      } else if (params.purpose === "domain") {
        if (!params.domain) throw new Error("missing_domain");
        result = await buyDomain({ data: { tenantId: tenant.id, domain: params.domain, years: params.years, provider: activeProvider.id } });
      } else {
        if (!params.quantity) throw new Error("missing_quantity");
        if (activeProvider.id === "fedapay") {
          result = await buyLive({ data: { tenantId: tenant.id, quantity: params.quantity } });
        } else {
          throw new Error("provider_not_supported_for_live");
        }
      }
      if (result.status === "redirect" && result.url) { window.location.assign(result.url); return; }
      toast.error("Le paiement n'est pas disponible pour cette opération.");
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";
      if (detail.includes("payment_phone_required") || detail.includes("phone_required")) toast.error("Ajoutez un numéro de téléphone valide avec son pays dans votre profil.");
      else if (detail.includes("payment_email_required")) toast.error("Une adresse e-mail valide est nécessaire pour ce paiement.");
      else if (detail.includes("pricing_unavailable")) toast.error("Le tarif des crédits Live est momentanément indisponible. Aucun paiement n’a été lancé.");
      else if (detail.includes("purchase_create_failed")) toast.error("Impossible d’enregistrer votre demande de crédits. Aucun paiement n’a été lancé.");
      else if (detail.includes("fedapay_country_unsupported")) toast.error("FedaPay ne prend pas en charge le pays associé à ce numéro.");
      else if (detail.includes("payment_provider_unavailable")) toast.error("FedaPay ne répond pas actuellement. Aucun montant n’a été débité.");
      else if (detail.includes("payment_provider_error")) toast.error("FedaPay a refusé la création du paiement. Aucun montant n’a été débité.");
      else toast.error("Impossible de démarrer le paiement. Aucun montant n’a été débité.");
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
            <Button className="mt-5 min-h-12 w-full" size="lg" disabled={busy || !activeProvider || (params.purpose === "domain" && domainQuote.data?.status !== "ok")} onClick={startPayment}>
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

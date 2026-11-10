import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { z } from "zod";
import { ArrowLeft, Check, CreditCard, Lock, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useTenant } from "@/modules/tenant-context";
import { Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { PaymentLogo } from "@/components/payments/PaymentLogos";
import { paymentsConfigured, createAltCheckout, createSubscriptionCheckout } from "@/lib/payments.functions";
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
});

export const Route = createFileRoute("/_authenticated/app/$slug/payment")({
  validateSearch: searchSchema,
  head: () => ({ meta: [{ title: "Paiement sécurisé — ElooGo" }, { name: "description", content: "Choisissez votre prestataire de paiement." }] }),
  component: PaymentPage,
});

const providers = [
  { id: "fedapay", name: "FedaPay", detail: "Mobile Money et cartes selon votre opérateur", logo: "mobile_money" },
  { id: "qospay", name: "QosPay", detail: "Mobile Money · activation production requise", logo: "mobile_money" },
  { id: "kkiapay", name: "KKiaPay", detail: "Mobile Money et cartes · identifiants requis", logo: "mobile_money" },
  { id: "stripe", name: "Carte bancaire", detail: "Visa, Mastercard via Stripe", logo: "card" },
  { id: "paypal", name: "PayPal", detail: "Compte PayPal ou carte via PayPal", logo: "paypal" },
] as const;

function PaymentPage() {
  const { tenant, can } = useTenant();
  const params = Route.useSearch();
  const cfg = useServerFn(paymentsConfigured);
  const alt = useServerFn(createAltCheckout);
  const stripeSubscription = useServerFn(createSubscriptionCheckout);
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
  const [selected, setSelected] = useState<"stripe" | "paypal" | "fedapay" | "qospay" | "kkiapay">("fedapay");
  const [busy, setBusy] = useState(false);
  if (!can("billing.manage") && !can("settings.manage")) return <Forbidden />;

  // QosPay and KKiaPay stay unavailable until their server-side checkout and signed
  // confirmation handlers are configured. Never display an unverified provider as ready.
  const ready: Record<string, boolean> = {
    fedapay: Boolean(config.data?.fedapay && params.region === "africa"),
    qospay: false,
    kkiapay: false,
    stripe: Boolean(config.data?.stripe),
    paypal: Boolean(config.data?.paypal),
  };
  const totalLabel = params.purpose === "domain"
    ? domainQuote.data?.status === "ok" ? `${(domainQuote.data.price * params.years).toFixed(2)} USD` : "Vérification du domaine…"
    : params.purpose === "live" ? `${(params.quantity ?? 0).toLocaleString("fr-FR")} messages`
    : `ElooGo ${params.plan ?? "Pro"} · ${params.cycle === "yearly" ? "Annuel" : "Mensuel"}`;

  async function startPayment() {
    if (!ready[selected]) return toast.error("Ce prestataire n'est pas encore opérationnel.");
    setBusy(true);
    try {
      let result: { status: string; url?: string };
      if (params.purpose === "subscription") {
        if (!params.plan) throw new Error("missing_plan");
        const base = { tenantId: tenant.id, plan: params.plan, cycle: params.cycle, region: params.region };
        result = selected === "stripe"
          ? await stripeSubscription({ data: base })
          : await alt({ data: { ...base, provider: selected === "paypal" ? "paypal" : "fedapay" } });
      } else if (params.purpose === "domain") {
        if (!params.domain) throw new Error("missing_domain");
        result = await buyDomain({ data: { tenantId: tenant.id, domain: params.domain, years: params.years, provider: selected === "stripe" ? "stripe" : selected === "paypal" ? "paypal" : "fedapay" } });
      } else {
        if (!params.quantity) throw new Error("missing_quantity");
        if (selected !== "fedapay") throw new Error("provider_not_supported_for_live");
        result = await buyLive({ data: { tenantId: tenant.id, quantity: params.quantity } });
      }
      if (result.status === "redirect" && result.url) { window.location.assign(result.url); return; }
      toast.error("Le paiement n'est pas activé pour cette opération.");
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";
      if (detail.includes("payment_phone_required")) toast.error("Ajoutez un numéro de téléphone valide aux coordonnées de votre espace.");
      else if (detail.includes("payment_email_required")) toast.error("Une adresse e-mail valide est nécessaire pour ce paiement.");
      else toast.error("Impossible de démarrer le paiement. Aucun montant n'a été débité.");
    } finally { setBusy(false); }
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-3 py-5 sm:px-6 sm:py-9">
      <Link to="/app/$slug/billing" params={{ slug: tenant.slug }} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Retour</Link>
      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="min-w-0">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary"><CreditCard className="h-6 w-6" /></span>
            <div><p className="text-xs font-semibold uppercase tracking-[.16em] text-primary">ElooGo · Paiement sécurisé</p><h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Choisissez votre prestataire</h1></div>
          </div>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">Sélectionnez le service de paiement que vous souhaitez utiliser. Vous serez ensuite redirigé vers son espace sécurisé pour confirmer la transaction.</p>
          <div className="mt-6 space-y-3">
            {providers.map((provider) => {
              const active = selected === provider.id;
              const available = ready[provider.id] && (params.purpose !== "live" || provider.id === "fedapay");
              return <button key={provider.id} type="button" disabled={!available} onClick={() => setSelected(provider.id)} className={`flex w-full min-w-0 items-center gap-3 rounded-2xl border bg-card p-4 text-left transition sm:gap-4 sm:p-5 ${active ? "border-primary ring-2 ring-primary/20" : "hover:border-foreground/30"} disabled:cursor-not-allowed disabled:opacity-55`}>
                <PaymentLogo method={provider.logo} className="h-11 w-16 shrink-0" />
                <span className="min-w-0 flex-1"><span className="block font-semibold">{provider.name}</span><span className="mt-0.5 block text-xs leading-5 text-muted-foreground">{provider.detail}</span><span className={`mt-1 inline-flex text-[11px] font-medium ${available ? "text-emerald-600" : "text-muted-foreground"}`}>{available ? "Disponible" : provider.id === "qospay" ? "Mode Live non confirmé" : provider.id === "kkiapay" ? "Configuration requise" : params.purpose === "live" ? "Non disponible pour les crédits Live" : "Non configuré"}</span></span>
                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${active ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40"}`}>{active && <Check className="h-3 w-3" />}</span>
              </button>;
            })}
          </div>
          <div className="mt-5 flex items-start gap-3 rounded-xl border bg-muted/30 p-4 text-xs leading-5 text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /><p>La confirmation est vérifiée côté serveur. Un simple retour du navigateur ne suffit jamais à valider un paiement.</p></div>
        </section>
        <aside className="h-fit rounded-2xl border bg-card p-5 shadow-sm lg:sticky lg:top-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Récapitulatif</p>
          <h2 className="mt-2 break-words text-lg font-semibold">{totalLabel}</h2>
          {params.purpose === "domain" && domainQuote.data?.status !== "ok" && <p className="mt-2 text-xs text-muted-foreground">Le prix et la disponibilité seront confirmés avant le lancement du paiement.</p>}
          <div className="my-5 border-t" />
          <div className="flex items-center justify-between gap-3 text-sm"><span className="text-muted-foreground">Prestataire</span><span className="font-semibold">{providers.find(p => p.id === selected)?.name}</span></div>
          <Button className="mt-5 w-full" size="lg" disabled={busy || !ready[selected] || (params.purpose === "domain" && domainQuote.data?.status !== "ok")} onClick={startPayment}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Lock className="mr-2 h-4 w-4" />}Continuer vers le paiement</Button>
          <p className="mt-3 text-center text-[11px] text-muted-foreground">Connexion sécurisée · Aucun paiement sans confirmation</p>
        </aside>
      </div>
    </main>
  );
}

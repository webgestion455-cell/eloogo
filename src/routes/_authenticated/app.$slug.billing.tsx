import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { X } from "lucide-react";
import { PaymentLogo } from "@/components/payments/PaymentLogos";
import { PLAN_MATRIX, FEATURE_LABELS, type FeatureKey } from "@/lib/plan-features";
import { toast } from "sonner";
import { Check, Loader2 } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { db } from "@/lib/db";
import { formatDateTime, statusText } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { createSubscriptionCheckout, createAltCheckout, paymentsConfigured, getQosPayOperators } from "@/lib/payments.functions";
import { REGIONS, formatPrice, usePlanPrices, useRegion, methodsFor } from "@/lib/pricing";

export const Route = createFileRoute("/_authenticated/app/$slug/billing")({
  validateSearch: z.object({ plan: z.enum(["pro", "business"]).optional(), cycle: z.enum(["monthly", "yearly"]).optional() }),
  head: () => ({ meta: [{ title: "Abonnement — ElooGo" }, { name: "description", content: "Plan et facturation." }, { property: "og:title", content: "Abonnement — ElooGo" }, { property: "og:description", content: "Plan et facturation." }] }),
  component: Billing,
});


function Billing() {
  const { tenant, can } = useTenant();
  const search = Route.useSearch();
  const [yearly, setYearly] = useState(search.cycle === "yearly");
  const auto = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);
  const checkout = useServerFn(createSubscriptionCheckout);
  const cfg = useServerFn(paymentsConfigured);
  const loadOperators = useServerFn(getQosPayOperators);
  const { data: qosOperators = [] } = useQuery({ queryKey: ["qospay-operators", tenant.id], queryFn: () => loadOperators({ data: { tenantId: tenant.id } }), staleTime: 60_000, retry: 1 });
  const alt = useServerFn(createAltCheckout);
  const [region, setRegion, regionReady] = useRegion();
  const { data: prices } = usePlanPrices();
  const [method, setMethod] = useState<string>("card");
  const [qosOperatorId, setQosOperatorId] = useState("");
  
  // Keep plans and subscription data independent from provider configuration.
  const billingQuery = useQuery({
    queryKey: ["billing", tenant.id],
    queryFn: async () => {
      const [s, p, inv] = await Promise.all([
        db.from("subscriptions").select("*").eq("tenant_id", tenant.id).maybeSingle(),
        db.from("plans").select("*").order("sort"),
        db.from("invoices").select("*").eq("tenant_id", tenant.id).order("created_at", { ascending: false }),
      ]);
      if (p.error) throw p.error;
      return { sub: s.data, plans: p.data ?? [], invoices: inv.data ?? [] };
    },
    retry: 1,
  });
  const cfgQuery = useQuery({ queryKey: ["billing-payment-config", tenant.id], queryFn: () => cfg(), staleTime: 60_000, retry: 0 });
  const data = billingQuery.data ? {
    ...billingQuery.data,
    stripe: cfgQuery.data?.stripe ?? false,
    cfg: cfgQuery.data ?? {
      stripe: false, paypal: false, fedapay: false, qospay: false, qosPayOperators: [],
      visible: { card: true, paypal: true, mobile_money: true },
    },
  } : undefined;

  const regionMethods = methodsFor(region);
  // Expose FedaPay and QOSPAY as distinct choices. A shared "Mobile Money"
  // option silently preferred FedaPay whenever QOSPAY discovery was delayed.
  const methods: Array<"fedapay" | "qospay" | "card" | "paypal"> = data?.cfg ? [
    ...(regionMethods.includes("mobile_money") && data.cfg.visible.mobile_money && data.cfg.fedapay ? ["fedapay"] : []),
    ...(regionMethods.includes("mobile_money") && data.cfg.visible.mobile_money && data.cfg.qospay ? ["qospay"] : []),
    ...(regionMethods.includes("card") && data.cfg.visible.card && data.cfg.stripe ? ["card"] : []),
    ...(regionMethods.includes("paypal") && data.cfg.visible.paypal && data.cfg.paypal ? ["paypal"] : []),
  ] : [];

  const methodsKey = methods.join(",");
  useEffect(() => {
    if (!methods.length || methods.includes(method as (typeof methods)[number])) return;
    setMethod(methods[0]!);
  }, [methodsKey, method]);

  useEffect(() => {
    // Wait for region detection and provider configuration before auto-opening checkout.
    // Otherwise a fast cached query can attempt checkout using the temporary "world" region.
    if (!auto.current && search.plan && data && regionReady && methods.length) {
      auto.current = true;
      if (!(search.plan === data.sub?.plan_code && data.sub?.status === "active")) void choose(search.plan);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, search.plan, regionReady, region, methodsKey]);

  
  if (!can("billing.manage")) return <Forbidden />;
  if (billingQuery.isLoading) return <><PageHeader title="Abonnement" desc="Gérez votre plan, votre cycle de facturation et vos factures." /><div className="grid min-h-48 place-items-center rounded-xl border bg-card p-6 text-sm text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin" />Chargement de vos offres et de votre facturation…</div></>;
  if (billingQuery.isError) return <><PageHeader title="Abonnement" desc="Gérez votre plan, votre cycle de facturation et vos factures." /><div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-sm"><p className="font-semibold">Les informations de facturation ne sont pas disponibles pour le moment.</p><p className="mt-1 text-muted-foreground">Vos abonnements et factures n’ont pas été modifiés. Réessayez le chargement.</p><Button className="mt-4 rounded-full" onClick={() => void billingQuery.refetch()}>Réessayer</Button></div></>;
  async function choose(code: string) {
    if (!methods.length) {
      toast.info("Aucun moyen de paiement opérationnel n’est actuellement configuré.");
      return;
    }
    setBusy(code);
    try {
      const base = { tenantId: tenant.id, plan: code as "pro" | "business", cycle: (yearly ? "yearly" : "monthly") as "yearly" | "monthly", region };
      const m = methods.includes(method as (typeof methods)[number]) ? method as (typeof methods)[number] : methods[0];
      const provider = m === "paypal" ? "paypal" : m === "qospay" ? "qospay" : "fedapay";
      const selectedQosOperatorId = qosOperatorId || qosOperators[0]?.operatorId;
      const r = m === "card" ? await checkout({ data: base }) : await alt({ data: { ...base, region, provider, ...(provider === "qospay" && selectedQosOperatorId ? { qosOperatorId: selectedQosOperatorId } : {}) } });
      if (r.status === "redirect") window.location.href = r.url;
      else if (r.status === "pending") toast.success("Demande Mobile Money envoyée. Confirmez le paiement sur votre téléphone ; l’abonnement sera activé après confirmation.");
      else toast.info("Le paiement en ligne n'est pas encore activé sur la plateforme.");
    } catch (error) {
      console.error("Subscription checkout failed", error);
      const detail = error instanceof Error ? error.message : "";
      if (detail.includes("qospay_operator_discovery_failed")) {
        toast.error("QOSPAY ne parvient pas à charger les opérateurs de votre pays. Vérifiez l’activation des routes de collecte auprès de QOSIC.");
      } else if (detail.includes("qospay_operator_unavailable")) {
        toast.error("Aucun opérateur QOSPAY de collecte en XOF n’est configuré pour le pays de cet espace.");
      } else if (detail.includes("qospay_collection_failed")) {
        toast.error("QOSPAY a refusé ou n’a pas pu démarrer la collecte. Vérifiez le compte marchand, le portefeuille et les opérateurs activés.");
      } else if (detail.includes("invalid_plan") || detail.includes("invalid_payment_region")) {
        toast.error("Le tarif ou le moyen de paiement de cette région n’est pas disponible. Vérifiez la région sélectionnée.");
      } else if (detail.includes("payment_phone_required")) {
        toast.error("Ajoutez un numéro de téléphone valide aux coordonnées de votre espace pour utiliser Mobile Money.");
      } else if (detail.includes("payment_email_required")) {
        toast.error("Une adresse e-mail valide est nécessaire pour ouvrir le paiement sécurisé.");
      } else if (detail.includes("payment_provider")) {
        toast.error("Le prestataire de paiement ne répond pas correctement. Aucun paiement n’a été confirmé ; réessayez dans quelques instants.");
      } else if (detail.includes("forbidden")) {
        toast.error("Votre compte ne dispose pas de l’autorisation de gérer cet abonnement.");
      } else {
        toast.error("Impossible d’ouvrir le paiement pour le moment. Aucun paiement n’a été confirmé ; réessayez dans quelques instants.");
      }
    }
    setBusy(null);
  }
  return (
    <>
      <PageHeader title="Abonnement" desc="Gérez votre plan, votre cycle de facturation et vos factures." />
      {data && !data.stripe && !data.cfg.paypal && !data.cfg.fedapay && !data.cfg.qospay && <div className="mb-6 rounded-xl border border-pink/40 bg-pink/10 p-4 text-sm">Le paiement en ligne n'est pas encore activé. Dès que la plateforme connecte son prestataire, les boutons ci-dessous ouvriront la page de paiement sécurisée.</div>}
      <section className="grid gap-2 rounded-xl border bg-card p-5 text-sm shadow-soft sm:grid-cols-4">
        <p><span className="block text-muted-foreground">Plan actuel</span><b>{data?.plans.find((p) => p.code === data.sub?.plan_code)?.name ?? "—"}</b></p>
        <p><span className="block text-muted-foreground">Statut</span><b>{statusText(data?.sub?.status, tenant.locale)}</b></p>
        <p><span className="block text-muted-foreground">Cycle</span><b>{data?.sub?.billing_cycle === "yearly" ? "Annuel" : "Mensuel"}</b></p>
        <p><span className="block text-muted-foreground">{data?.sub?.cancel_at_period_end ? "Fin le" : "Renouvellement"}</span><b>{data?.sub?.current_period_end ? formatDateTime(data.sub.current_period_end) : "—"}</b></p>
      </section>
      <div className="mt-6 flex min-w-0 justify-center px-1"><div className="inline-flex max-w-full flex-wrap justify-center rounded-full border p-1 text-sm">
        <button onClick={() => setYearly(false)} className={`rounded-full px-4 py-1.5 ${!yearly ? "bg-foreground text-background" : "text-muted-foreground"}`}>Mensuel</button>
        <button onClick={() => setYearly(true)} className={`rounded-full px-4 py-1.5 ${yearly ? "bg-foreground text-background" : "text-muted-foreground"}`}>Annuel <span className="ml-1 rounded-full bg-pink px-1.5 text-[10px] text-pink-foreground">-17 %</span></button>
      </div></div>
      <div className="mt-4 flex flex-wrap justify-center gap-2 text-xs">{REGIONS.map((r) => <button key={r.id} onClick={() => setRegion(r.id)} className={`rounded-full border px-3 py-1.5 ${region === r.id ? "border-pink bg-pink/10 font-semibold" : "text-muted-foreground"}`}>{r.label}</button>)}</div>
      {data && regionReady && !operatorsQuery.isLoading && methods.length === 0 && (
        <div role="status" className="mx-auto mt-4 max-w-2xl rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
          <p className="font-semibold">Aucun moyen de paiement n’est activé pour {REGIONS.find((item) => item.id === region)?.label ?? "cette région"}.</p>
          <p className="mt-1 text-muted-foreground">Le paiement Mobile Money dépend du prestataire activé pour votre région. Sélectionnez l’Afrique (FCFA) ou demandez à l’administrateur d’activer un prestataire pour votre région.</p>
        </div>
      )}
      <div className="mt-4 grid min-w-0 gap-2 sm:grid-cols-3">
        {methods.map((m) => { const logo: "mobile_money" | "card" | "paypal" = m === "fedapay" || m === "qospay" ? "mobile_money" : m; const labels: Record<typeof m, string> = { card: "Carte bancaire", paypal: "PayPal", fedapay: "Mobile Money (FedaPay)", qospay: "Mobile Money (QOSPAY)" }; const label = labels[m]; return (
          <button key={m} onClick={() => setMethod(m)} className={`group flex items-center gap-3 rounded-2xl border bg-card p-3 text-left text-sm transition duration-300 hover:-translate-y-0.5 hover:shadow-soft ${method === m ? "border-pink ring-2 ring-pink/30" : ""}`}><PaymentLogo method={logo} className="h-10 w-14 shrink-0" /><span className="min-w-0"><span className="block font-semibold">{label}</span><span className="text-xs text-success">Disponible</span></span></button>); })}
      </div>
      {method === "qospay" && qosOperators.length > 0 && (
        <div className="mx-auto mt-3 max-w-xl rounded-xl border bg-card p-4">
          <label className="mb-2 block text-sm font-medium" htmlFor="billing-qos-operator">Opérateur Mobile Money</label>
          <select id="billing-qos-operator" className="h-10 w-full rounded-lg border bg-background px-3 text-sm" value={(qosOperatorId || qosOperators[0]?.operatorId || "")} onChange={(event) => setQosOperatorId(event.target.value)}>
            {qosOperators.map((operator: { countryCode: string; operatorId: string; description: string; name: string }) => <option key={operator.countryCode + operator.operatorId} value={operator.operatorId}>{operator.description} · {operator.name}</option>)}
          </select>
          <p className="mt-2 text-xs text-muted-foreground">La demande sera envoyée au numéro de téléphone enregistré dans les coordonnées de votre espace.</p>
        </div>
      )}
      <div className="mt-6 grid min-w-0 gap-4 md:grid-cols-3">
        {data && data.plans.map((p) => {
          const current = p.code === data.sub?.plan_code && data.sub?.status === "active";
          const trial = p.code === data.sub?.plan_code && data.sub?.status === "trialing";
          const rp = prices?.find((x) => x.plan_code === p.code && x.region === region);
          const price = rp ? (yearly ? Number(rp.yearly) : Number(rp.monthly)) : yearly ? Number(p.price_yearly) : Number(p.price_monthly);
          const cur = rp?.currency ?? "EUR";
          return (
            <div key={p.code} className={`flex min-w-0 flex-col break-words rounded-2xl border bg-card p-4 sm:p-6 ${current ? "ring-2 ring-pink" : ""}`}>
              <p className="font-semibold">{p.name}</p>
              <p className="mt-2 break-words text-3xl font-semibold tracking-tight sm:text-4xl">{formatPrice(price, cur)}<span className="text-sm font-normal text-muted-foreground">/{yearly ? "an" : "mois"}</span></p>
              <ul className="mt-4 flex-1 space-y-1.5 text-sm text-muted-foreground">
                <li className="flex gap-2 text-foreground"><Check className="h-4 w-4 shrink-0 text-pink" />{p.features.max_users} utilisateurs · {p.features.commission ?? 0} % de commission</li>
                {(Object.keys(FEATURE_LABELS) as FeatureKey[]).map((k) => { const on = Boolean((PLAN_MATRIX.find((m) => m.code === p.code)?.features ?? p.features)[k]); return <li key={k} className={`flex gap-2 ${on ? "text-foreground" : "opacity-50 line-through"}`}>{on ? <Check className="h-4 w-4 shrink-0 text-pink" /> : <X className="h-4 w-4 shrink-0" />}{FEATURE_LABELS[k]}</li>; })}
              </ul>
              <Button className="mt-5 w-full rounded-full" variant={current ? "outline" : "default"} disabled={current || p.code === "essentiel" || busy !== null || methods.length === 0} onClick={() => choose(p.code)}>
                {busy === p.code && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{current ? "Plan actuel" : p.code === "essentiel" ? "Gratuit" : trial ? "Payer et garder ce plan" : "Choisir ce plan"}
              </Button>
            </div>
          );
        })}
      </div>
      <section className="mt-8 min-w-0 rounded-xl border bg-card p-4 shadow-soft sm:p-5">
        <h2 className="font-semibold">Factures</h2>
        {data?.invoices.length ? <ul className="mt-3 divide-y text-sm">{data.invoices.map((i) => <li key={i.id} className="flex justify-between py-2"><span>{formatDateTime(i.created_at, tenant.locale)} · {statusText(i.status, tenant.locale)}</span><span className="flex gap-3">{i.amount} {i.currency}{i.hosted_url && <a href={i.hosted_url} target="_blank" rel="noreferrer" className="underline">Voir</a>}</span></li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">Aucune facture pour l'instant.</p>}
      </section>
    </>
  );
}

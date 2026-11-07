import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { X } from "lucide-react";
import { PLAN_MATRIX, FEATURE_LABELS, type FeatureKey } from "@/lib/plan-features";
import { Check, Loader2 } from "lucide-react";
import { db } from "@/lib/db";
import { formatDateTime, statusText } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { REGIONS, formatPrice, usePlanPrices, useRegion } from "@/lib/pricing";

export const Route = createFileRoute("/_authenticated/app/$slug/billing")({
  validateSearch: z.object({ plan: z.enum(["pro", "business"]).optional(), cycle: z.enum(["monthly", "yearly"]).optional() }),
  head: () => ({ meta: [{ title: "Abonnement — ElooGo" }, { name: "description", content: "Plan et facturation." }, { property: "og:title", content: "Abonnement — ElooGo" }, { property: "og:description", content: "Plan et facturation." }] }),
  component: Billing,
});


function Billing() {
  const { tenant, can } = useTenant();
  const search = Route.useSearch();
  const [yearly, setYearly] = useState(search.cycle === "yearly");
  const [region, setRegion, regionReady] = useRegion();
  const { data: prices } = usePlanPrices();
  
  // Keep plans and subscription data independent from provider configuration.
  const billingQuery = useQuery({
    queryKey: ["billing", tenant.id],
    queryFn: async () => {
      // Load each billing resource independently. A missing/temporarily unavailable
      // subscriptions or invoices table must never blank the plans page.
      const [subscriptionResult, plansResult, invoicesResult] = await Promise.allSettled([
        db.from("subscriptions").select("*").eq("tenant_id", tenant.id).maybeSingle(),
        db.from("plans").select("*").order("sort", { ascending: true }),
        db.from("invoices").select("*").eq("tenant_id", tenant.id).order("created_at", { ascending: false }),
      ]);
      const subscription = subscriptionResult.status === "fulfilled" ? subscriptionResult.value : null;
      const plans = plansResult.status === "fulfilled" ? plansResult.value : null;
      const invoices = invoicesResult.status === "fulfilled" ? invoicesResult.value : null;
      if (subscription?.error) console.warn("Billing subscription data unavailable:", subscription.error.message);
      if (plans?.error) console.warn("Billing plan catalog unavailable:", plans.error.message);
      if (invoices?.error) console.warn("Billing invoice history unavailable:", invoices.error.message);
      return {
        sub: subscription && !subscription.error ? subscription.data : null,
        plans: plans && !plans.error && plans.data?.length ? plans.data : PLAN_MATRIX,
        invoices: invoices && !invoices.error ? invoices.data ?? [] : [],
      };
    },
    retry: 2,
    retryDelay: (attempt) => Math.min(500 * 2 ** attempt, 3000),
  });
  const data = billingQuery.data;

  if (!can("billing.manage")) return <Forbidden />;
  if (billingQuery.isLoading) return <><PageHeader title="Abonnement" desc="Gérez votre plan, votre cycle de facturation et vos factures." /><div className="grid min-h-48 place-items-center rounded-xl border bg-card p-6 text-sm text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin" />Chargement de vos offres et de votre facturation…</div></>;
  if (billingQuery.isError) return <><PageHeader title="Abonnement" desc="Gérez votre plan, votre cycle de facturation et vos factures." /><div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-sm"><p className="font-semibold">Les informations de facturation ne sont pas disponibles pour le moment.</p><p className="mt-1 text-muted-foreground">Vos abonnements et factures n’ont pas été modifiés. Réessayez le chargement.</p><Button className="mt-4 rounded-full" onClick={() => void billingQuery.refetch()}>Réessayer</Button></div></>;
  function choose(code: string) {
    const target = new URLSearchParams({ type: "subscription", plan: code, cycle: yearly ? "yearly" : "monthly", region });
    window.location.assign(`/app/${tenant.slug}/payment-checkout?${target.toString()}`);
  }
  return (
    <>
      <PageHeader title="Abonnement" desc="Gérez votre plan, votre cycle de facturation et vos factures." />
      <section className="grid gap-2 rounded-xl border bg-card p-5 text-sm shadow-soft sm:grid-cols-4">
        <p><span className="block text-muted-foreground">Plan actuel</span><b>{data?.plans.find((p) => p.code === data.sub?.plan_code)?.name ?? "—"}</b></p>
        <p><span className="block text-muted-foreground">Statut</span><b>{data?.sub?.plan_code === "essentiel" ? "Gratuit à vie" : statusText(data?.sub?.status, tenant.locale)}</b></p>
        <p><span className="block text-muted-foreground">Cycle</span><b>{data?.sub?.plan_code === "essentiel" ? "Sans facturation" : data?.sub?.billing_cycle === "yearly" ? "Annuel" : "Mensuel"}</b></p>
        <p><span className="block text-muted-foreground">{data?.sub?.cancel_at_period_end ? "Fin le" : "Renouvellement"}</span><b>{data?.sub?.plan_code === "essentiel" ? "Aucune échéance" : data?.sub?.current_period_end ? formatDateTime(data.sub.current_period_end) : "—"}</b></p>
      </section>
      <div className="mt-6 flex min-w-0 justify-center px-1"><div className="inline-flex max-w-full flex-wrap justify-center rounded-full border p-1 text-sm">
        <button onClick={() => setYearly(false)} className={`rounded-full px-4 py-1.5 ${!yearly ? "bg-foreground text-background" : "text-muted-foreground"}`}>Mensuel</button>
        <button onClick={() => setYearly(true)} className={`rounded-full px-4 py-1.5 ${yearly ? "bg-foreground text-background" : "text-muted-foreground"}`}>Annuel <span className="ml-1 rounded-full bg-pink px-1.5 text-[10px] text-pink-foreground">-17 %</span></button>
      </div></div>
      <div className="mt-4 flex flex-wrap justify-center gap-2 text-xs">{REGIONS.map((r) => <button key={r.id} onClick={() => setRegion(r.id)} className={`rounded-full border px-3 py-1.5 ${region === r.id ? "border-pink bg-pink/10 font-semibold" : "text-muted-foreground"}`}>{r.label}</button>)}</div>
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
                <li className="flex gap-2 text-foreground"><Check className="h-4 w-4 shrink-0 text-pink" />{p.features?.max_users ?? "—"} utilisateurs · {p.features?.commission ?? 0} % de commission</li>
                {(Object.keys(FEATURE_LABELS) as FeatureKey[]).map((k) => { const on = Boolean((PLAN_MATRIX.find((m) => m.code === p.code)?.features ?? p.features)[k]); return <li key={k} className={`flex gap-2 ${on ? "text-foreground" : "opacity-50 line-through"}`}>{on ? <Check className="h-4 w-4 shrink-0 text-pink" /> : <X className="h-4 w-4 shrink-0" />}{FEATURE_LABELS[k]}</li>; })}
              </ul>
              <Button className="mt-5 w-full rounded-full" variant={current ? "outline" : "default"} disabled={current || p.code === "essentiel" || !regionReady} onClick={() => choose(p.code)}>
                {current ? (p.code === "essentiel" ? "Plan gratuit actuel" : "Plan actuel") : p.code === "essentiel" ? "Gratuit" : trial ? "Payer et garder ce plan" : "Choisir ce plan"}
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

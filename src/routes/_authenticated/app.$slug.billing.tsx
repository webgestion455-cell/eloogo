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
import { paymentsConfigured } from "@/lib/payments.functions";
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
  const cfg = useServerFn(paymentsConfigured);
  const [region, setRegion, regionReady] = useRegion();
  const { data: prices } = usePlanPrices();
  const [method, setMethod] = useState<string>("card");
  
  const { data } = useQuery({
    queryKey: ["billing", tenant.id],
    queryFn: async () => {
      const [s, p, inv, c] = await Promise.all([db.from("subscriptions").select("*").eq("tenant_id", tenant.id).maybeSingle(), db.from("plans").select("*").order("sort"), db.from("invoices").select("*").eq("tenant_id", tenant.id).order("created_at", { ascending: false }), cfg()]);
      return { sub: s.data, plans: p.data ?? [], invoices: inv.data ?? [], stripe: c.stripe, cfg: c };
    },
  });

  const methods = data?.cfg ? methodsFor(region).filter((m) => data.cfg.visible[m as "card" | "paypal" | "mobile_money"] !== false && (m === "card" ? data.cfg.stripe : m === "paypal" ? data.cfg.paypal : data.cfg.fedapay)) : [];

  const methodsKey = methods.join(",");
  useEffect(() => {
    if (!methods.length || methods.includes(method)) return;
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
  async function choose(code: string) {
    if (!methods.length) {
      toast.info("Aucun moyen de paiement opérationnel n’est actuellement configuré.");
      return;
    }
    setBusy(code);
    const selectedRegion = region;
    const selectedCycle = yearly ? "yearly" : "monthly";
    window.location.assign(`/app/${tenant.slug}/payment?purpose=subscription&plan=${code}&cycle=${selectedCycle}&region=${selectedRegion}`);
  }
  return (
    <>
      <PageHeader title="Abonnement" desc="Gérez votre plan, votre cycle de facturation et vos factures." />
      {data && !data.stripe && !data.cfg.paypal && !data.cfg.fedapay && <div className="mb-6 rounded-xl border border-pink/40 bg-pink/10 p-4 text-sm">Le paiement en ligne n'est pas encore activé. Dès que la plateforme connecte son prestataire, les boutons ci-dessous ouvriront la page de paiement sécurisée.</div>}
      <section aria-label="Détails de l’abonnement" className="rounded-2xl border border-border/80 bg-card px-4 shadow-sm sm:px-5">
        <dl className="grid gap-x-10 sm:grid-cols-2">
          <div className="flex min-w-0 items-center justify-between gap-4 border-b py-3.5 text-sm">
            <dt className="shrink-0 text-muted-foreground">Plan actuel</dt>
            <dd className="min-w-0 text-right font-semibold text-foreground">{data?.plans.find((p) => p.code === data.sub?.plan_code)?.name ?? "—"}</dd>
          </div>
          <div className="flex min-w-0 items-center justify-between gap-4 border-b py-3.5 text-sm">
            <dt className="shrink-0 text-muted-foreground">Statut</dt>
            <dd className="min-w-0 text-right font-semibold text-foreground">{statusText(data?.sub?.status, tenant.locale)}</dd>
          </div>
          <div className="flex min-w-0 items-center justify-between gap-4 border-b py-3.5 text-sm sm:border-b-0">
            <dt className="shrink-0 text-muted-foreground">Cycle</dt>
            <dd className="min-w-0 text-right font-semibold text-foreground">{data?.sub?.billing_cycle === "yearly" ? "Annuel" : "Mensuel"}</dd>
          </div>
          <div className="flex min-w-0 items-center justify-between gap-4 py-3.5 text-sm">
            <dt className="shrink-0 text-muted-foreground">{data?.sub?.cancel_at_period_end ? "Fin de période" : "Renouvellement"}</dt>
            <dd className="min-w-0 break-words text-right font-semibold tabular-nums text-foreground">{data?.sub?.current_period_end ? formatDateTime(data.sub.current_period_end) : "—"}</dd>
          </div>
        </dl>
      </section>
      <div className="mt-6 flex min-w-0 justify-center px-1"><div className="inline-flex max-w-full flex-wrap justify-center rounded-full border p-1 text-sm">
        <button onClick={() => setYearly(false)} className={`rounded-full px-4 py-1.5 ${!yearly ? "bg-foreground text-background" : "text-muted-foreground"}`}>Mensuel</button>
        <button onClick={() => setYearly(true)} className={`rounded-full px-4 py-1.5 ${yearly ? "bg-foreground text-background" : "text-muted-foreground"}`}>Annuel <span className="ml-1 rounded-full bg-pink px-1.5 text-[10px] text-pink-foreground">-17 %</span></button>
      </div></div>
      <div className="mt-4 flex flex-wrap justify-center gap-2 text-xs">{REGIONS.map((r) => <button key={r.id} onClick={() => setRegion(r.id)} className={`rounded-full border px-3 py-1.5 ${region === r.id ? "border-pink bg-pink/10 font-semibold" : "text-muted-foreground"}`}>{r.label}</button>)}</div>
      {data && regionReady && methods.length === 0 && (
        <div role="status" className="mx-auto mt-4 max-w-2xl rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
          <p className="font-semibold">Aucun moyen de paiement n’est activé pour {REGIONS.find((item) => item.id === region)?.label ?? "cette région"}.</p>
          <p className="mt-1 text-muted-foreground">Le paiement Mobile Money FedaPay est actuellement disponible en Afrique (FCFA). Sélectionnez cette région ou demandez à l’administrateur d’activer un prestataire pour votre région.</p>
        </div>
      )}
      <div className="mt-4 grid min-w-0 gap-2 sm:grid-cols-3">
        {methods.map((m) => { const on = m === "card" ? data?.cfg.stripe : m === "paypal" ? data?.cfg.paypal : data?.cfg.fedapay; const label = { card: "Carte bancaire", paypal: "PayPal", mobile_money: "Mobile Money (FedaPay)" }[m]; return (
          <button key={m} onClick={() => setMethod(m)} className={`group flex items-center gap-3 rounded-xl border border-border/80 bg-background p-3 text-left text-sm transition-all duration-200 hover:border-primary/40 hover:bg-accent/40 ${method === m ? "border-pink ring-2 ring-pink/30" : ""}`}><PaymentLogo method={m} className="h-10 w-14 shrink-0" /><span className="min-w-0"><span className="block font-semibold">{label}</span><span className={`text-xs ${on ? "text-success" : "text-muted-foreground"}`}>{on ? "Disponible" : "Pas encore activé"}</span></span></button>); })}
      </div>
      <div className="mt-6 grid min-w-0 gap-4 md:grid-cols-3">
        {data && data.plans.map((p) => {
          const current = p.code === data.sub?.plan_code && data.sub?.status === "active";
          const trial = p.code === data.sub?.plan_code && data.sub?.status === "trialing";
          const rp = prices?.find((x) => x.plan_code === p.code && x.region === region);
          const price = rp ? (yearly ? Number(rp.yearly) : Number(rp.monthly)) : yearly ? Number(p.price_yearly) : Number(p.price_monthly);
          const cur = rp?.currency ?? "EUR";
          return (
            <div key={p.code} className={`flex min-w-0 flex-col break-words rounded-2xl border border-border/80 bg-card p-4 shadow-sm transition-shadow hover:shadow-md sm:p-6 ${current ? "border-primary ring-2 ring-primary/25" : ""}`}>
              <p className="font-semibold">{p.name}</p>
              <p className="mt-2 break-words text-3xl font-semibold tracking-tight sm:text-4xl">{formatPrice(price, cur)}<span className="text-sm font-normal text-muted-foreground">/{yearly ? "an" : "mois"}</span></p>
              <ul className="mt-4 flex-1 space-y-1.5 text-sm text-muted-foreground">
                <li className="flex gap-2 text-foreground"><Check className="h-4 w-4 shrink-0 text-pink" />{p.features.max_users} utilisateurs · {p.features.commission ?? 0} % de commission</li>
                {(Object.keys(FEATURE_LABELS) as FeatureKey[]).map((k) => { const on = Boolean((PLAN_MATRIX.find((m) => m.code === p.code)?.features ?? p.features)[k]); return <li key={k} className={`flex gap-2 ${on ? "text-foreground" : "opacity-50 line-through"}`}>{on ? <Check className="h-4 w-4 shrink-0 text-pink" /> : <X className="h-4 w-4 shrink-0" />}{FEATURE_LABELS[k]}</li>; })}
              </ul>
              <Button className="mt-5 w-full rounded-lg" variant={current ? "outline" : "default"} disabled={current || p.code === "essentiel" || busy !== null || methods.length === 0} onClick={() => choose(p.code)}>
                {busy === p.code && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{current ? "Plan actuel" : p.code === "essentiel" ? "Gratuit" : trial ? "Payer et garder ce plan" : "Choisir ce plan"}
              </Button>
            </div>
          );
        })}
      </div>
      <section className="mt-10 min-w-0 border-t border-border/70 pt-5">
        <h2 className="font-semibold">Factures</h2>
        {data?.invoices.length ? (
          <div className="mt-3 overflow-x-auto rounded-xl border border-border/80">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="bg-muted/40 text-xs text-muted-foreground">
                <tr><th scope="col" className="px-4 py-3 text-left font-medium">Date</th><th scope="col" className="px-4 py-3 text-left font-medium">Statut</th><th scope="col" className="px-4 py-3 text-right font-medium">Montant</th><th scope="col" className="px-4 py-3 text-right font-medium">Document</th></tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {data.invoices.map((i) => (
                  <tr key={i.id} className="transition-colors hover:bg-muted/20">
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDateTime(i.created_at, tenant.locale)}</td>
                    <td className="px-4 py-3">{statusText(i.status, tenant.locale)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">{i.amount} {i.currency}</td>
                    <td className="px-4 py-3 text-right">{i.hosted_url ? <a href={i.hosted_url} target="_blank" rel="noreferrer" className="font-medium text-primary underline-offset-4 hover:underline">Consulter</a> : <span className="text-muted-foreground">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="mt-2 text-sm text-muted-foreground">Aucune facture pour l'instant.</p>}
      </section>
    </>
  );
}

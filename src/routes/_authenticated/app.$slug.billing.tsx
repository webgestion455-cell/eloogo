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
import {
  createFedaPaySubscriptionCheckout, paymentsConfigured,
  getQosPaySubscriptionOperators, startQosPaySubscriptionCollection, checkQosPaySubscriptionStatus,
  getPendingQosPaySubscription,
} from "@/lib/payments.functions";
import { REGIONS, formatPrice, usePlanPrices, useRegion, methodsFor } from "@/lib/pricing";
import { normalizePaymentCountry } from "@/lib/payment-routing";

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
  const fedaPayCheckout = useServerFn(createFedaPaySubscriptionCheckout);
  const [region, setRegion, regionReady] = useRegion();
  const { data: prices } = usePlanPrices();
  const [method, setMethod] = useState<string>("card");
  const [qosOperator, setQosOperator] = useState("");
  const [qosPhone, setQosPhone] = useState("");
  const [qosReference, setQosReference] = useState<string | null>(null);
  const [qosStatus, setQosStatus] = useState<"pending" | "failed" | "review_required">("pending");
  const qosRequest = useRef<{ signature: string; id: string } | null>(null);
  const [qosRestoreDone, setQosRestoreDone] = useState(false);
  const [checkingQos, setCheckingQos] = useState(false);
  const isBenin = normalizePaymentCountry(String(tenant.country ?? "")) === "BJ";
  useEffect(() => { if (isBenin && regionReady && region !== "africa") setRegion("africa"); }, [isBenin, regionReady, region, setRegion]);
  const qosOperatorsFn = useServerFn(getQosPaySubscriptionOperators);
  const qosStartFn = useServerFn(startQosPaySubscriptionCollection);
  const qosCheckFn = useServerFn(checkQosPaySubscriptionStatus);
  const qosRestoreFn = useServerFn(getPendingQosPaySubscription);
  
  // Each billing resource loads independently so a missing invoice or subscription never hides the plan catalogue.
  const subscriptionQuery = useQuery({
    queryKey: ["billing-subscription", tenant.id],
    queryFn: async () => {
      const result = await db.from("subscriptions").select("*").eq("tenant_id", tenant.id).maybeSingle();
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const sub = subscriptionQuery.data;
  const plansQuery = useQuery({
    queryKey: ["billing-plans"],
    queryFn: async () => {
      const result = await db.from("plans").select("*").order("sort");
      if (result.error) throw result.error;
      return result.data ?? [];
    },
  });
  const plans = plansQuery.data ?? [];
  const invoicesQuery = useQuery({
    queryKey: ["billing-invoices", tenant.id],
    queryFn: async () => {
      const result = await db.from("invoices").select("*").eq("tenant_id", tenant.id).order("created_at", { ascending: false });
      if (result.error) throw result.error;
      return result.data ?? [];
    },
  });
  const invoices = invoicesQuery.data ?? [];
  const paymentConfig = useQuery({
    queryKey: ["payment-config", tenant.id],
    queryFn: () => cfg(),
    staleTime: 30_000,
  });
  const cfgData = paymentConfig.data;

  const { data: qosOperatorData } = useQuery({
    queryKey: ["qospay-subscription-operators", tenant.id],
    queryFn: () => qosOperatorsFn({ data: { tenantId: tenant.id } }),
    enabled: isBenin && Boolean(cfgData?.qospay),
  });

  useEffect(() => {
    if (!isBenin || qosReference) {
      setQosRestoreDone(true);
      return;
    }
    let active = true;
    void qosRestoreFn({ data: { tenantId: tenant.id } }).then((pending) => {
      if (!active || !pending) return;
      setQosReference(pending.transRef);
      setQosStatus(pending.status);
    }).catch((error) => {
      console.warn("QOSPAY pending attempt restore deferred", error instanceof Error ? error.name : "unknown");
    }).finally(() => {
      if (active) setQosRestoreDone(true);
    });
    return () => { active = false; };
  }, [tenant.id, isBenin, qosReference]);

  const methods = cfgData ? methodsFor(region).filter((m) =>
    cfgData.visible[m as "card" | "mobile_money"] !== false
    && (isBenin ? (cfgData.qospay || cfgData.fedapay) : cfgData.fedapay)
  ) : [];

  useEffect(() => {
    if (!qosReference || qosStatus !== "pending") return;
    let cancelled = false;
    let timer: number | undefined;
    let attempt = 0;
    const schedule = () => {
      const delays = [5000, 15000, 30000, 60000];
      const baseDelay = delays[Math.min(attempt, delays.length - 1)]!;
      attempt += 1;
      timer = window.setTimeout(() => { void poll(); }, baseDelay + Math.floor(Math.random() * 1200));
    };
    const poll = async () => {
      if (cancelled) return;
      try {
        const result = await qosCheckFn({ data: { tenantId: tenant.id, transRef: qosReference } });
        if (cancelled) return;
        if (result.status === "paid") {
          toast.success("Paiement QosPay confirmé. Votre abonnement est activé.");
          window.location.reload();
          return;
        }
        if (result.status === "failed") {
          setQosStatus("failed");
          qosRequest.current = null;
          toast.error("Le paiement QosPay a été refusé ou annulé. Aucun abonnement n'a été activé.");
          return;
        }
        if (result.status === "review_required") {
          setQosStatus("review_required");
          toast.warning("QosPay ne fournit pas encore un statut final. Le paiement est conservé en vérification pour éviter un double débit.");
          return;
        }
      } catch (error) {
        console.warn("QOSPAY automatic status reconciliation deferred", error instanceof Error ? error.name : "unknown");
      }
      if (!cancelled) schedule();
    };
    schedule();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [qosReference, qosStatus, tenant.id]);

  const methodsKey = methods.join(",");
  useEffect(() => {
    if (!methods.length || methods.includes(method)) return;
    setMethod(methods[0]!);
  }, [methodsKey, method]);

  useEffect(() => {
    // Wait for region detection and provider configuration before auto-opening checkout.
    // Otherwise a fast cached query can attempt checkout using the temporary "world" region.
    if (!auto.current && search.plan && subscriptionQuery.isSuccess && regionReady && methods.length) {
      auto.current = true;
      if (!(search.plan === sub?.plan_code && sub?.status === "active")
        && !(isBenin && method === "mobile_money" && cfgData?.qospay)) void choose(search.plan);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sub, subscriptionQuery.isSuccess, search.plan, regionReady, region, methodsKey]);

  
  if (!can("billing.manage")) return <Forbidden />;
  async function choose(code: string) {
    if (typeof window !== "undefined") {
      window.location.assign(`/app/${tenant.slug}/payment?purpose=subscription&plan=${encodeURIComponent(code)}&cycle=${yearly ? "yearly" : "monthly"}`);
      return;
    }
    if (isBenin && !qosRestoreDone) {
      toast.info("Vérification de vos éventuels paiements en cours…");
      return;
    }
    if (qosReference && qosStatus !== "failed") {
      toast.info("Une demande QosPay est encore en cours ou nécessite une vérification. N'effectuez pas un second paiement.");
      return;
    }
    if (!methods.length) {
      toast.info("Aucun moyen de paiement opérationnel n’est actuellement configuré.");
      return;
    }
    setBusy(code);
    try {
      const base = { tenantId: tenant.id, plan: code as "pro" | "business", cycle: (yearly ? "yearly" : "monthly") as "yearly" | "monthly", region };
      const m = methods.includes(method) ? method : methods[0];
      if (m === "mobile_money" && isBenin && cfgData?.qospay) {
        if (!qosOperator || !qosPhone.trim()) {
          toast.error("Sélectionnez votre opérateur Mobile Money et saisissez le numéro à débiter.");
          setBusy(null);
          return;
        }
        const signature = JSON.stringify([tenant.id, code, base.cycle, region, qosOperator, qosPhone.replace(/\D/g, "")]);
        if (!qosRequest.current || qosRequest.current.signature !== signature) {
          qosRequest.current = { signature, id: crypto.randomUUID() };
        }
        const result = await qosStartFn({ data: { ...base, operatorId: qosOperator, msisdn: qosPhone, idempotencyKey: qosRequest.current.id } });
        setQosReference(result.transRef);
        setQosStatus("pending");
        toast.info("Demande envoyée. Confirmez le paiement sur votre téléphone. ElooGo vérifie automatiquement le statut auprès de QosPay.");
      } else {
        const r = await fedaPayCheckout({ data: { ...base, region, provider: "fedapay" } });
        if (r.status === "redirect") window.location.href = r.url;
        else toast.info("Le paiement en ligne n'est pas encore activé sur la plateforme.");
      }
    } catch (error) {
      console.error("Subscription checkout failed", error);
      const detail = error instanceof Error ? error.message : "";
      if (detail.includes("invalid_plan") || detail.includes("invalid_payment_region")) {
        toast.error("Le tarif ou le moyen de paiement de cette région n’est pas disponible. Vérifiez la région sélectionnée.");
      } else if (detail.includes("payment_phone_required")) {
        toast.error("Ajoutez un numéro de téléphone valide aux coordonnées de votre espace pour utiliser Mobile Money.");
      } else if (detail.includes("payment_email_required")) {
        toast.error("Une adresse e-mail valide est nécessaire pour ouvrir le paiement sécurisé.");
      } else if (detail.includes("invalid_payment_operator") || detail.includes("invalid_payment_phone")) {
        toast.error("Vérifiez l'opérateur et le numéro Mobile Money.");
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
      {paymentConfig.isFetched && !cfgData?.fedapay && !cfgData?.qospay && <div className="mb-6 rounded-xl border border-pink/40 bg-pink/10 p-4 text-sm">Le paiement en ligne n'est pas encore activé. Dès que la plateforme connecte son prestataire, les boutons ci-dessous ouvriront la page de paiement sécurisée.</div>}
      <section className="grid gap-2 rounded-xl border bg-card p-5 text-sm shadow-soft sm:grid-cols-4">
        <p><span className="block text-muted-foreground">Plan actuel</span><b>{plans.find((p) => p.code === sub?.plan_code)?.name ?? "—"}</b></p>
        <p><span className="block text-muted-foreground">Statut</span><b>{statusText(sub?.status, tenant.locale)}</b></p>
        <p><span className="block text-muted-foreground">Cycle</span><b>{sub?.billing_cycle === "yearly" ? "Annuel" : "Mensuel"}</b></p>
        <p><span className="block text-muted-foreground">{sub?.cancel_at_period_end ? "Fin le" : "Renouvellement"}</span><b>{sub?.current_period_end ? formatDateTime(sub.current_period_end) : "—"}</b></p>
      </section>
      <div className="mt-6 flex min-w-0 justify-center px-1"><div className="inline-flex max-w-full flex-wrap justify-center rounded-full border p-1 text-sm">
        <button onClick={() => setYearly(false)} className={`rounded-full px-4 py-1.5 ${!yearly ? "bg-foreground text-background" : "text-muted-foreground"}`}>Mensuel</button>
        <button onClick={() => setYearly(true)} className={`rounded-full px-4 py-1.5 ${yearly ? "bg-foreground text-background" : "text-muted-foreground"}`}>Annuel <span className="ml-1 rounded-full bg-pink px-1.5 text-[10px] text-pink-foreground">-17 %</span></button>
      </div></div>
      <div className="hidden mt-4 flex flex-wrap justify-center gap-2 text-xs">{REGIONS.map((r) => <button key={r.id} onClick={() => setRegion(r.id)} className={`rounded-full border px-3 py-1.5 ${region === r.id ? "border-pink bg-pink/10 font-semibold" : "text-muted-foreground"}`}>{r.label}</button>)}</div>
      {paymentConfig.isFetched && regionReady && methods.length === 0 && (
        <div role="status" className="mx-auto mt-4 max-w-2xl rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
          <p className="font-semibold">Aucun moyen de paiement n’est activé pour {REGIONS.find((item) => item.id === region)?.label ?? "cette région"}.</p>
          <p className="mt-1 text-muted-foreground">Les moyens de paiement s’affichent uniquement lorsqu’un prestataire dispose d’une connexion API validée et d’une autorisation active pour votre pays. Vous pourrez vérifier leur disponibilité sur la page de paiement sécurisée.</p>
        </div>
      )}
      <div className="hidden mt-4 grid min-w-0 gap-2 sm:grid-cols-3">
        {methods.map((m) => { const on = isBenin ? (cfgData?.qospay || cfgData?.fedapay) : cfgData?.fedapay; const label = "Mobile Money"; return (
          <button key={m} onClick={() => setMethod(m)} className={`group flex items-center gap-3 rounded-2xl border bg-card p-3 text-left text-sm transition duration-300 hover:-translate-y-0.5 hover:shadow-soft ${method === m ? "border-pink ring-2 ring-pink/30" : ""}`}><PaymentLogo method={m} className="h-10 w-14 shrink-0" /><span className="min-w-0"><span className="block font-semibold">{label}</span><span className={`text-xs ${on ? "text-success" : "text-muted-foreground"}`}>{on ? (m === "mobile_money" && isBenin && cfgData?.qospay ? "QOSPAY prioritaire" : isBenin ? "FedaPay disponible" : "Disponible") : "Pas encore activé"}</span></span></button>); })}
      </div>
      {isBenin && method === "mobile_money" && cfgData?.qospay && (
        <section className="hidden mx-auto mt-4 grid w-full max-w-xl gap-3 rounded-xl border bg-card p-4">
          <div>
            <label htmlFor="qos-operator" className="mb-1 block text-sm font-medium">Opérateur Mobile Money</label>
            <select id="qos-operator" value={qosOperator} onChange={(event) => setQosOperator(event.target.value)} className="h-11 w-full rounded-lg border bg-background px-3 text-sm">
              <option value="">Choisir un opérateur</option>
              {(qosOperatorData?.operators ?? []).map((operator) => <option key={operator.id} value={operator.id}>{operator.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="qos-phone" className="mb-1 block text-sm font-medium">Numéro Mobile Money</label>
            <input id="qos-phone" value={qosPhone} onChange={(event) => setQosPhone(event.target.value)} inputMode="tel" autoComplete="tel" placeholder="Ex. 01XXXXXXXX" className="h-11 w-full rounded-lg border bg-background px-3 text-sm" />
          </div>
          <p className="text-xs text-muted-foreground">Une demande de paiement sera envoyée à l'opérateur. L'abonnement ne sera activé qu'après confirmation du statut auprès de QOSPAY.</p>
          {qosReference && (
            <div className="rounded-lg border border-pink/30 bg-pink/5 p-3">
              <p className="text-sm font-medium">{qosStatus === "failed" ? "Paiement non abouti" : qosStatus === "review_required" ? "Vérification complémentaire requise" : "Paiement en attente de confirmation"}</p>
              <p className="mt-1 break-all text-xs text-muted-foreground">Référence : {qosReference}</p>
              <p className="mt-1 text-xs text-muted-foreground">{qosStatus === "failed" ? "Vous pouvez effectuer une nouvelle tentative. Une nouvelle référence sera créée." : qosStatus === "review_required" ? "Ne relancez pas ce paiement. Contactez le support ElooGo avec cette référence." : "Ne relancez pas une seconde demande tant que ce paiement n'a pas reçu de statut final."}</p>
              <Button type="button" className="mt-3 w-full" variant="outline" disabled={checkingQos || qosStatus === "failed" || qosStatus === "review_required"} onClick={async () => {
                setCheckingQos(true);
                try {
                  const result = await qosCheckFn({ data: { tenantId: tenant.id, transRef: qosReference } });
                  if (result.status === "paid") { toast.success("Paiement confirmé. Votre abonnement est activé."); window.location.reload(); }
                  else if (result.status === "failed") { setQosStatus("failed"); qosRequest.current = null; toast.error("Le paiement a été refusé ou annulé. Aucun abonnement n'a été activé."); }
                  else if (result.status === "review_required") { setQosStatus("review_required"); toast.warning("QosPay ne fournit pas encore un statut final exploitable. La demande reste bloquée pour éviter un double débit."); }
                  else toast.info("Le prestataire indique que le paiement est toujours en attente.");
                } catch (error) { console.error("QOSPAY status check failed", error); toast.error("Impossible de vérifier le paiement pour le moment."); }
                finally { setCheckingQos(false); }
              }}>
                {checkingQos && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Vérifier le paiement
              </Button>
            </div>
          )}
        </section>
      )}
      <div className="mt-6 grid min-w-0 gap-4 md:grid-cols-3">
        {plansQuery.isLoading ? <p className="py-6 text-center text-sm text-muted-foreground">Chargement des offres…</p> : plansQuery.isError ? <p className="py-6 text-center text-sm text-destructive">Impossible de charger les offres. Actualisez la page.</p> : plans.map((p) => {
          const current = p.code === sub?.plan_code && sub?.status === "active";
          const trial = p.code === sub?.plan_code && sub?.status === "trialing";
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
              <Button className="mt-5 w-full rounded-full" variant={current ? "outline" : "default"} disabled={current || p.code === "essentiel" || busy !== null} onClick={() => choose(p.code)}>
                {busy === p.code && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{current ? "Plan actuel" : p.code === "essentiel" ? "Gratuit" : trial ? "Payer et garder ce plan" : "Choisir ce plan"}
              </Button>
            </div>
          );
        })}
      </div>
      <section className="mt-8 min-w-0 rounded-xl border bg-card p-4 shadow-soft sm:p-5">
        <h2 className="font-semibold">Factures</h2>
        {invoicesQuery.isError ? <p className="mt-2 text-sm text-destructive">Impossible de charger les factures.</p> : invoices.length ? <ul className="mt-3 divide-y text-sm">{invoices.map((i) => <li key={i.id} className="flex justify-between py-2"><span>{formatDateTime(i.created_at, tenant.locale)} · {statusText(i.status, tenant.locale)}</span><span className="flex gap-3">{i.amount} {i.currency}{i.hosted_url && <a href={i.hosted_url} target="_blank" rel="noreferrer" className="underline">Voir</a>}</span></li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">Aucune facture pour l'instant.</p>}
      </section>
    </>
  );
}

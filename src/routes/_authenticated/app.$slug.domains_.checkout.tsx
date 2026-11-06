import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { ArrowLeft, Check, Globe, Loader2, Lock, ShieldCheck } from "lucide-react";
import { useTenant } from "@/modules/tenant-context";
import { Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { PaymentLogo } from "@/components/payments/PaymentLogos";
import { quoteDomain, purchaseDomain } from "@/lib/domains.functions";
import { paymentsConfigured, getQosPayOperators } from "@/lib/payments.functions";

export const Route = createFileRoute("/_authenticated/app/$slug/domains_/checkout")({
  validateSearch: z.object({ domain: z.string().max(253) }),
  head: () => ({ meta: [{ title: "Paiement du domaine — ElooGo" }, { name: "description", content: "Finalisez l'achat de votre nom de domaine." }, { property: "og:title", content: "Paiement du domaine — ElooGo" }, { property: "og:description", content: "Achat de domaine sécurisé." }] }),
  component: Checkout,
});

const ERR: Record<string, string> = {
  plan_required: "Les domaines sont inclus dans les plans Pro et Business.", not_configured: "L'achat de domaine n'est pas encore activé sur ElooGo.",
  unavailable: "Ce domaine n'est plus disponible. Choisissez-en un autre.", provider_not_configured: "Ce moyen de paiement n'est pas encore activé.",
  provider_error: "Le prestataire de paiement a refusé la demande. Essayez un autre moyen de paiement ou réessayez dans un instant.",\n  qospay_operator_discovery_failed: "QOSPAY ne parvient pas à charger les opérateurs. Vérifiez auprès de QOSIC que la collecte est activée pour votre compte marchand.",\n  qospay_operator_unavailable: "Aucun opérateur QOSPAY de collecte en XOF n’est configuré pour le pays de cet espace.",\n  qospay_collection_failed: "QOSPAY n’a pas accepté la demande. Vérifiez l’activation du compte marchand, les routes de collecte et le portefeuille QOSPAY.",
};
const METHODS = [
  { id: "fedapay" as const, logo: "mobile_money", label: "Mobile Money (FedaPay)", desc: "MTN MoMo, Moov, Orange, Wave", key: "mobile_money" as const },
  { id: "qospay" as const, logo: "mobile_money", label: "Mobile Money (QOSPAY)", desc: "Paiement direct par opérateur", key: "mobile_money" as const },
  { id: "stripe" as const, logo: "card", label: "Carte bancaire", desc: "Visa, Mastercard", key: "card" as const },
  { id: "paypal" as const, logo: "paypal", label: "PayPal", desc: "Compte PayPal ou carte", key: "paypal" as const },
];

function Checkout() {
  const { tenant, can } = useTenant();
  const { domain } = Route.useSearch();
  const quote = useServerFn(quoteDomain), buy = useServerFn(purchaseDomain), cfg = useServerFn(paymentsConfigured);
  const q = useQuery({ queryKey: ["dq", tenant.id, domain], queryFn: () => quote({ data: { tenantId: tenant.id, domain } }), retry: false });
  const pay = useQuery({ queryKey: ["pay-cfg"], queryFn: () => cfg() });
  const loadOperators = useServerFn(getQosPayOperators);
  const operatorsQuery = useQuery({ queryKey: ["qospay-operators", tenant.id], queryFn: () => loadOperators({ data: { tenantId: tenant.id } }), staleTime: 60_000, retry: 1 });
  const qosOperators = operatorsQuery.data ?? [];
  const [years, setYears] = useState(1);
  const [method, setMethod] = useState<(typeof METHODS)[number]["id"] | null>(null);
  const [busy, setBusy] = useState(false);
  const [qosOperatorId, setQosOperatorId] = useState("");
  if (!can("settings.manage")) return <Forbidden />;

  const methods = METHODS.filter((m) => pay.data?.visible[m.key] !== false).map((m) => ({ ...m, on: m.id === "stripe" ? pay.data?.stripe : m.id === "paypal" ? pay.data?.paypal : m.id === "qospay" ? Boolean(pay.data?.qospay) : pay.data?.fedapay }));
  const chosen = method && methods.some((m) => m.id === method && m.on)
    ? method
    : methods.find((m) => m.on)?.id ?? null;
  const price = q.data?.status === "ok" ? q.data.price : null;
  const total = price != null ? price * years : null;
  const xof = q.data?.status === "ok" && total != null ? Math.ceil((total * q.data.xofRate) / 100) * 100 : null;

  async function submit() {
    if (!chosen) return toast.error("Choisissez un moyen de paiement.");
    setBusy(true);
    try {
      const selectedQosOperatorId = qosOperatorId || qosOperators[0]?.operatorId;
      const r = await buy({ data: { tenantId: tenant.id, domain, years, provider: chosen, ...(chosen === "qospay" && selectedQosOperatorId ? { qosOperatorId: selectedQosOperatorId } : {}) } });
      if (r.status === "redirect") { window.location.href = r.url; return; }
      if (r.status === "pending") { toast.success("Demande Mobile Money envoyée. Confirmez le paiement sur votre téléphone ; le domaine sera enregistré après confirmation."); setBusy(false); return; }
      toast.error(ERR[r.status] ?? "Achat impossible pour le moment.");
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";
      if (detail.includes("payment_phone_required")) toast.error("Ajoutez un numéro de téléphone valide aux coordonnées de votre espace.");
      else if (detail.includes("payment_email_required")) toast.error("Une adresse e-mail valide est nécessaire pour le paiement.");\n      else if (detail.includes("qospay_operator_discovery_failed")) toast.error(ERR.qospay_operator_discovery_failed);\n      else if (detail.includes("qospay_operator_unavailable")) toast.error(ERR.qospay_operator_unavailable);\n      else if (detail.includes("qospay_collection_failed")) toast.error(ERR.qospay_collection_failed);
      else toast.error("Le paiement n'a pas pu démarrer. Vérifiez votre connexion et réessayez.");
    }
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-5xl animate-rise">
      <Link to="/app/$slug/domains" params={{ slug: tenant.slug }} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Retour aux domaines</Link>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight md:text-3xl">Finaliser l'achat</h1>
      <p className="mt-1 text-sm text-muted-foreground">Trois étapes : durée, moyen de paiement, puis paiement sécurisé.</p>

      {q.isLoading ? <div className="mt-10 grid place-items-center py-16"><Loader2 className="h-8 w-8 animate-spin text-pink" /><p className="mt-3 text-sm text-muted-foreground">Vérification de la disponibilité en temps réel…</p></div>
      : q.data?.status !== "ok" ? <div className="mt-8 rounded-2xl border bg-card p-8 text-center"><p className="font-semibold">{ERR[q.data?.status ?? "unavailable"] ?? "Domaine indisponible."}</p><Button asChild className="mt-4 rounded-full"><Link to="/app/$slug/domains" params={{ slug: tenant.slug }}>Chercher un autre domaine</Link></Button></div>
      : pay.isLoading ? <div className="mt-8 rounded-2xl border bg-card p-6 text-sm text-muted-foreground">Vérification des moyens de paiement sécurisés…</div>
      : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-6">
            {!operatorsQuery.isLoading && methods.every((m) => !m.on) && <div role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm"><p className="font-semibold">Aucun prestataire de paiement opérationnel.</p><p className="mt-1 text-muted-foreground">L’achat ne peut pas démarrer tant qu’un moyen de paiement actif et son traitement de confirmation ne sont pas configurés. Contactez l’administrateur ElooGo.</p></div>}
            <section className="rounded-2xl border bg-card p-5 shadow-soft">
              <p className="text-xs font-semibold uppercase tracking-wider text-pink">Étape 1</p>
              <h2 className="mt-1 font-semibold">Durée d'enregistrement</h2>
              <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {[1, 2, 3, 4, 5].map((y) => (
                  <button key={y} onClick={() => setYears(y)} className={`rounded-xl border p-3 text-center transition ${years === y ? "border-pink bg-pink/5 ring-2 ring-pink/30" : "hover:border-foreground/30"}`}>
                    <span className="block text-lg font-semibold">{y}</span><span className="text-xs text-muted-foreground">an{y > 1 ? "s" : ""}</span>
                  </button>
                ))}
              </div>
              <p className="mt-3 text-xs text-muted-foreground">Renouvellement automatique ensuite, chaque année. Vous pouvez l'arrêter à tout moment.</p>
            </section>
            <section className="rounded-2xl border bg-card p-5 shadow-soft">
              <p className="text-xs font-semibold uppercase tracking-wider text-pink">Étape 2</p>
              <h2 className="mt-1 font-semibold">Moyen de paiement</h2>
              <div className="mt-4 grid gap-2">
                {methods.map((m) => (
                  <button key={m.id} disabled={!m.on} onClick={() => setMethod(m.id)} className={`flex items-center gap-3 rounded-xl border p-3 text-left transition disabled:opacity-50 ${chosen === m.id ? "border-pink bg-pink/5 ring-2 ring-pink/30" : "hover:border-foreground/30"}`}>
                    <PaymentLogo method={m.logo} className="h-10 w-14 shrink-0" />
                    <span className="min-w-0 flex-1"><span className="block font-medium">{m.label}</span><span className="block truncate text-xs text-muted-foreground">{m.on ? m.desc : "Pas encore activé"}</span></span>
                    <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${chosen === m.id ? "border-pink bg-pink text-pink-foreground" : ""}`}>{chosen === m.id && <Check className="h-3 w-3" />}</span>
                  </button>
                ))}
              </div>
            </section>
            {chosen === "qospay" && qosOperators.length > 0 && (
              <section className="rounded-2xl border bg-card p-5 shadow-soft">
                <label className="mb-2 block text-sm font-medium" htmlFor="domain-qos-operator">Opérateur Mobile Money</label>
                <select id="domain-qos-operator" className="h-10 w-full rounded-lg border bg-background px-3 text-sm" value={(qosOperatorId || qosOperators[0]?.operatorId || "")} onChange={(event) => setQosOperatorId(event.target.value)}>
                  {qosOperators.map((operator: { countryCode: string; operatorId: string; description: string; name: string }) => <option key={operator.countryCode + operator.operatorId} value={operator.operatorId}>{operator.description} · {operator.name}</option>)}
                </select>
                <p className="mt-2 text-xs text-muted-foreground">Le paiement sera demandé au numéro de téléphone enregistré dans votre espace.</p>
              </section>
            )}
          </div>
          <aside className="h-fit rounded-2xl border bg-card p-5 shadow-deep lg:sticky lg:top-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-pink">Étape 3 · Récapitulatif</p>
            <div className="mt-3 flex items-center gap-3 rounded-xl bg-muted/60 p-3"><Globe className="h-5 w-5 shrink-0 text-pink" /><span className="min-w-0 break-all font-semibold">{q.data.domain}</span></div>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Prix par an</dt><dd>{price} $</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Durée</dt><dd>{years} an{years > 1 ? "s" : ""}</dd></div>
              <div className="flex justify-between gap-2 border-t pt-3 text-base font-semibold"><dt>Total</dt><dd>{total} $</dd></div>
              {(chosen === "fedapay" || chosen === "qospay") && xof && <p className="text-right text-xs text-muted-foreground">Soit environ {xof.toLocaleString("fr-FR")} FCFA en Mobile Money</p>}
            </dl>
            <Button className="mt-5 w-full rounded-full" size="lg" disabled={busy || !chosen} onClick={submit}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Lock className="mr-2 h-4 w-4" />}Payer {total} $</Button>
            <ul className="mt-4 space-y-1.5 text-xs text-muted-foreground">
              <li className="flex gap-2"><ShieldCheck className="h-4 w-4 shrink-0 text-success" />Paiement chiffré chez le prestataire, ElooGo ne voit jamais vos données bancaires.</li>
              <li className="flex gap-2"><Check className="h-4 w-4 shrink-0 text-success" />Domaine enregistré automatiquement après confirmation du paiement.</li>
              <li className="flex gap-2"><Check className="h-4 w-4 shrink-0 text-success" />Remboursé si le domaine devient indisponible entre-temps.</li>
            </ul>
          </aside>
        </div>
      )}
    </div>
  );
}

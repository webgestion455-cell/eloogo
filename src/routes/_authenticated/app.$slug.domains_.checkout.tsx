import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { ArrowLeft, Check, Globe, Loader2, Lock, ShieldCheck } from "lucide-react";
import { useTenant } from "@/modules/tenant-context";
import { Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PaymentLogo } from "@/components/payments/PaymentLogos";
import { quoteDomain, purchaseDomain, getQosPayDomainOperators, getPendingQosPayDomainPurchase, checkQosPayDomainStatus } from "@/lib/domains.functions";
import { paymentsConfigured } from "@/lib/payments.functions";
import { normalizePaymentCountry } from "@/lib/payment-routing";

export const Route = createFileRoute("/_authenticated/app/$slug/domains_/checkout")({
  validateSearch: z.object({ domain: z.string().max(253) }),
  head: () => ({ meta: [{ title: "Paiement du domaine — ElooGo" }, { name: "description", content: "Finalisez l'achat de votre nom de domaine." }, { property: "og:title", content: "Paiement du domaine — ElooGo" }, { property: "og:description", content: "Achat de domaine sécurisé." }] }),
  component: Checkout,
});

const ERR: Record<string, string> = {
  plan_required: "Les domaines sont inclus dans les plans Pro et Business.", not_configured: "L'achat de domaine n'est pas encore activé sur ElooGo.",
  unavailable: "Ce domaine n'est plus disponible. Choisissez-en un autre.", provider_not_configured: "Ce moyen de paiement n'est pas encore activé.",
  provider_error: "Le prestataire de paiement a refusé la demande. Essayez un autre moyen de paiement ou réessayez dans un instant.",
};
const METHODS = [
  { id: "qospay" as const, logo: "mobile_money", label: "QosPay Mobile Money", desc: "MTN MoMo, Moov Money, Celtiis Cash", key: "mobile_money" as const },
  { id: "fedapay" as const, logo: "mobile_money", label: "Mobile Money", desc: "MTN MoMo, Moov, Orange, Wave", key: "mobile_money" as const },
  { id: "stripe" as const, logo: "card", label: "Carte bancaire", desc: "Visa, Mastercard", key: "card" as const },
  { id: "paypal" as const, logo: "paypal", label: "PayPal", desc: "Compte PayPal ou carte", key: "paypal" as const },
];

function Checkout() {
  const { tenant, can } = useTenant();
  const { domain } = Route.useSearch();
  const quote = useServerFn(quoteDomain), buy = useServerFn(purchaseDomain), cfg = useServerFn(paymentsConfigured);
  const operatorsFn = useServerFn(getQosPayDomainOperators), restoreFn = useServerFn(getPendingQosPayDomainPurchase), checkFn = useServerFn(checkQosPayDomainStatus);
  const q = useQuery({ queryKey: ["dq", tenant.id, domain], queryFn: () => quote({ data: { tenantId: tenant.id, domain } }), retry: false });
  const pay = useQuery({ queryKey: ["pay-cfg"], queryFn: () => cfg() });
  const isBenin = normalizePaymentCountry(String(tenant.country ?? "")) === "BJ";
  const qosOperators = useQuery({ queryKey: ["qospay-domain-operators", tenant.id], queryFn: () => operatorsFn({ data: { tenantId: tenant.id } }), enabled: isBenin && Boolean(pay.data?.qospay) });
  const [years, setYears] = useState(1);
  const [method, setMethod] = useState<(typeof METHODS)[number]["id"] | null>(null);
  const [busy, setBusy] = useState(false);
  const [qosOperator, setQosOperator] = useState("");
  const [qosPhone, setQosPhone] = useState("");
  const [qosReference, setQosReference] = useState<string | null>(null);
  const [qosStatus, setQosStatus] = useState<"pending" | "failed" | "review_required">("pending");
  const [qosRestoreDone, setQosRestoreDone] = useState(false);
  const qosRequest = useRef<{ signature: string; id: string } | null>(null);
  const methods = METHODS.filter((m) => isBenin ? m.id === "qospay" : m.id !== "qospay")
    .filter((m) => pay.data?.visible[m.key] !== false)
    .map((m) => ({ ...m, on: m.id === "qospay" ? pay.data?.qospay : m.id === "stripe" ? pay.data?.stripe : m.id === "paypal" ? pay.data?.paypal : pay.data?.fedapay }));
  const chosen = method && methods.some((m) => m.id === method && m.on)
    ? method
    : methods.find((m) => m.on)?.id ?? methods[0]?.id ?? null;
  const price = q.data?.status === "ok" ? q.data.price : null;
  const total = price != null ? price * years : null;
  const xof = q.data?.status === "ok" && total != null ? Math.ceil((total * q.data.xofRate) / 100) * 100 : null;

  useEffect(() => {
    if (!isBenin) { setQosRestoreDone(true); return; }
    if (q.isLoading) return;
    if (q.data?.status !== "ok" || qosReference) { setQosRestoreDone(true); return; }
    setQosRestoreDone(false);
    let active = true;
    void restoreFn({ data: { tenantId: tenant.id, domain } }).then((pending) => {
      if (!active || !pending) return;
      setQosReference(pending.transRef); setQosStatus(pending.status);
    }).catch((error) => console.warn("QOSPAY domain restore deferred", error instanceof Error ? error.name : "unknown"))
      .finally(() => { if (active) setQosRestoreDone(true); });
    return () => { active = false; };
  }, [tenant.id, isBenin, domain, q.isLoading, q.data?.status, qosReference]);

  useEffect(() => {
    if (!qosReference || qosStatus !== "pending") return;
    let cancelled = false; let timer: number | undefined; let attempt = 0;
    const schedule = () => { const delays = [5000, 15000, 30000, 60000]; const delay = delays[Math.min(attempt, 3)]!; attempt++; timer = window.setTimeout(() => { void poll(); }, delay + Math.floor(Math.random() * 1200)); };
    const poll = async () => {
      if (cancelled) return;
      try {
        const result = await checkFn({ data: { tenantId: tenant.id, domain, transRef: qosReference } });
        if (cancelled) return;
        if (result.status === "paid") { toast.success("Paiement confirmé. L'enregistrement du domaine est lancé."); window.location.href = "/app/" + tenant.slug + "/domains"; return; }
        if (result.status === "failed") { setQosStatus("failed"); qosRequest.current = null; toast.error("Le paiement QosPay a échoué. Aucun enregistrement n'a été effectué."); return; }
        if (result.status === "review_required") { setQosStatus("review_required"); toast.warning("La transaction nécessite une vérification. Ne relancez pas le paiement."); return; }
      } catch (error) { console.warn("QOSPAY domain status reconciliation deferred", error instanceof Error ? error.name : "unknown"); }
      if (!cancelled) schedule();
    };
    schedule();
    return () => { cancelled = true; if (timer !== undefined) window.clearTimeout(timer); };
  }, [qosReference, qosStatus, tenant.id, tenant.slug, domain]);

  async function submit() {
    if (!chosen) return toast.error("Choisissez un moyen de paiement.");
    if (qosReference && qosStatus !== "failed") return toast.info("Un paiement QosPay est encore en cours ou nécessite une vérification. N'effectuez pas un second paiement.");
    if (isBenin && !qosRestoreDone) return toast.info("Vérification de vos éventuels paiements en cours…");
    setBusy(true);
    try {
      if (chosen === "qospay") {
        if (!qosOperator || !qosPhone.trim()) { toast.error("Sélectionnez votre opérateur et saisissez le numéro Mobile Money."); return; }
        const signature = JSON.stringify([tenant.id, domain, years, qosOperator, qosPhone.replace(/\D/g, "")]);
        if (!qosRequest.current || qosRequest.current.signature !== signature) qosRequest.current = { signature, id: crypto.randomUUID() };
        const r = await buy({ data: { tenantId: tenant.id, domain, years, provider: "qospay", operatorId: qosOperator, msisdn: qosPhone, idempotencyKey: qosRequest.current.id } });
        if (r.status === "pending") { setQosReference(r.transRef); setQosStatus("pending"); toast.info("Demande envoyée. Confirmez le débit sur votre téléphone ; ElooGo vérifie le statut automatiquement."); }
        else if (r.status === "paid") { toast.success("Ce paiement a déjà été confirmé."); window.location.href = "/app/" + tenant.slug + "/domains"; }
        else if (r.status === "failed") { setQosStatus("failed"); qosRequest.current = null; toast.error("Cette tentative a échoué. Vous pouvez en démarrer une nouvelle."); }
        else if (r.status === "review_required") { setQosReference(r.transRef); setQosStatus("review_required"); toast.warning("Cette transaction doit être vérifiée par le support avant toute nouvelle tentative."); }
        else toast.error(ERR[r.status] ?? "QosPay n'est pas activé pour cet espace.");
        return;
      }
      const r = await buy({ data: { tenantId: tenant.id, domain, years, provider: chosen } });
      if (r.status === "redirect") { window.location.href = r.url; return; }
      toast.error(ERR[r.status] ?? "Achat impossible pour le moment.");
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";
      if (detail.includes("payment_phone_required")) toast.error("Ajoutez un numéro de téléphone valide aux coordonnées de votre espace.");
      else if (detail.includes("payment_email_required")) toast.error("Une adresse e-mail valide est nécessaire pour le paiement.");
      else toast.error("Le paiement n'a pas pu démarrer. Vérifiez votre connexion et réessayez.");
    } finally { setBusy(false); }
  }

  if (!can("settings.manage")) return <Forbidden />;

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
            {methods.every((m) => !m.on) && <div role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm"><p className="font-semibold">Aucun prestataire de paiement opérationnel.</p><p className="mt-1 text-muted-foreground">L’achat ne peut pas démarrer tant qu’un moyen de paiement actif et son traitement de confirmation ne sont pas configurés. Contactez l’administrateur ElooGo.</p></div>}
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
              {chosen === "qospay" && <div className="mt-4 space-y-3 rounded-xl border bg-muted/20 p-4">
                <label className="block space-y-1 text-sm"><span className="font-medium">Opérateur Mobile Money</span>
                  <select className="h-10 w-full rounded-md border bg-background px-3" value={qosOperator} onChange={(e) => setQosOperator(e.target.value)}>
                    <option value="">Choisir un opérateur</option>{(qosOperators.data?.operators ?? []).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </select>
                </label>
                <label className="block space-y-1 text-sm"><span className="font-medium">Numéro Mobile Money</span><Input value={qosPhone} onChange={(e) => setQosPhone(e.target.value)} placeholder="01XXXXXXXX" inputMode="tel" /></label>
                <p className="text-xs text-muted-foreground">Le numéro est normalisé au format international. Aucun e-mail n'est exigé pour ce paiement.</p>
              </div>}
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
            {qosReference && <div className="mt-4 rounded-lg border p-3 text-sm">
              <p className="font-medium">{qosStatus === "failed" ? "Paiement échoué" : qosStatus === "review_required" ? "Vérification complémentaire requise" : "Paiement QosPay en attente"}</p>
              <p className="mt-1 text-xs text-muted-foreground">Référence : {qosReference}</p>
              <p className="mt-1 text-xs text-muted-foreground">{qosStatus === "failed" ? "Vous pouvez effectuer une nouvelle tentative." : qosStatus === "review_required" ? "Ne relancez pas ce paiement ; contactez le support ElooGo." : "Ne relancez pas un second paiement. ElooGo vérifie le statut automatiquement."}</p>
            </div>}
            <Button className="mt-5 w-full rounded-full" size="lg" disabled={busy || !chosen || !methods.some((m) => m.id === chosen && m.on) || (chosen === "qospay" && (!qosRestoreDone || !qosOperator || !qosPhone.trim())) || (Boolean(qosReference) && qosStatus !== "failed")} onClick={submit}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Lock className="mr-2 h-4 w-4" />}Payer {total} $</Button>
            <ul className="mt-4 space-y-1.5 text-xs text-muted-foreground">
              <li className="flex gap-2"><ShieldCheck className="h-4 w-4 shrink-0 text-success" />Paiement chiffré chez le prestataire, ElooGo ne voit jamais vos données bancaires.</li>
              <li className="flex gap-2"><Check className="h-4 w-4 shrink-0 text-success" />Domaine enregistré automatiquement après confirmation du paiement.</li>
              <li className="flex gap-2"><Check className="h-4 w-4 shrink-0 text-success" />Toute anomalie d’enregistrement est signalée au support pour traitement.</li>
            </ul>
          </aside>
        </div>
      )}
    </div>
  );
}

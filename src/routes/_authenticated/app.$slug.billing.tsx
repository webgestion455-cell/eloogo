import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/app/$slug/billing")({
  head: () => ({ meta: [{ title: "Abonnement — Vitrelo" }, { name: "description", content: "Plan et facturation." }, { property: "og:title", content: "Abonnement — Vitrelo" }, { property: "og:description", content: "Plan et facturation." }] }),
  component: Billing,
});

function Billing() {
  const { tenant, can } = useTenant();
  const { data } = useQuery({
    queryKey: ["billing", tenant.id],
    queryFn: async () => {
      const [s, p] = await Promise.all([db.from("subscriptions").select("*").eq("tenant_id", tenant.id).maybeSingle(), db.from("plans").select("*").order("sort")]);
      return { sub: s.data, plans: p.data ?? [] };
    },
  });
  if (!can("billing.manage")) return <Forbidden />;
  return (
    <>
      <PageHeader title="Abonnement" />
      <div className="mb-6 rounded-xl border border-brass bg-brass/10 p-4 text-sm text-foreground">
        Le paiement en ligne n'est pas encore activé. Votre plan est actif en période d'essai ; les changements de plan, factures et historique de paiements apparaîtront ici dès la connexion d'un prestataire de paiement.
      </div>
      <section className="rounded-xl border bg-card p-5 shadow-soft text-sm">
        <p className="flex justify-between py-1"><span className="text-muted-foreground">Plan actuel</span><b>{data?.plans.find((p) => p.code === data.sub?.plan_code)?.name}</b></p>
        <p className="flex justify-between py-1"><span className="text-muted-foreground">Statut</span><b>{data?.sub?.status === "trialing" ? "Essai" : data?.sub?.status}</b></p>
        <p className="flex justify-between py-1"><span className="text-muted-foreground">Fin de période</span><b>{data?.sub?.current_period_end ? formatDateTime(data.sub.current_period_end) : "—"}</b></p>
      </section>
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {data?.plans.map((p) => (
          <div key={p.code} className={`rounded-xl border bg-card p-5 ${p.code === tenant.plan_code ? "border-primary ring-2 ring-primary/20" : ""}`}>
            <p className="font-semibold">{p.name}</p>
            <p className="font-display text-3xl">{Number(p.price_monthly)} €<span className="text-sm text-muted-foreground">/mois</span></p>
            <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
              <li>{p.features.max_users} utilisateurs</li>
              <li>Domaine personnalisé : {p.features.custom_domain ? "oui" : "non"}</li>
              <li>Suivi livraison en direct : {p.features.delivery_tracking ? "oui" : "non"}</li>
            </ul>
            <Button className="mt-4 w-full" variant="outline" disabled>{p.code === tenant.plan_code ? "Plan actuel" : "Bientôt disponible"}</Button>
          </div>
        ))}
      </div>
    </>
  );
}

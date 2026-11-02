import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { formatMoney, formatDateTime, t } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Stat, Pill } from "@/components/PageHeader";
import { GenericDashboard } from "@/modules/GenericDashboard";
import { GettingStarted, WelcomeTour } from "@/components/onboarding/GettingStarted";
import { Button } from "@/components/ui/button";
import { LiveChatDashboard } from "@/modules/LiveChatDashboard";

export const Route = createFileRoute("/_authenticated/app/$slug/")({
  head: () => ({ meta: [{ title: "Tableau de bord — ElooGo" }, { name: "description", content: "Vue d'ensemble de votre activité." }, { property: "og:title", content: "Tableau de bord — ElooGo" }, { property: "og:description", content: "Vue d'ensemble." }] }),
  component: DashboardSwitch,
});

function DashboardSwitch() {
  const { tenant, can } = useTenant();
  return <>{tenant.sector === "live_chat" ? <LiveChatDashboard /> : <>{can("settings.manage") && <><WelcomeTour /><GettingStarted /></>}{tenant.sector === "restaurant" ? <Dashboard /> : <GenericDashboard />}</>}</>;
}

function Dashboard() {
  const { tenant, can } = useTenant();
  const { data } = useQuery({
    queryKey: ["dash", tenant.id],
    queryFn: async () => {
      const since = new Date(); since.setHours(0, 0, 0, 0);
      const [orders, today, res, cust, sub, site, logs] = await Promise.all([
        db.from("orders").select("id, number, type, status, total, customer_name, created_at").eq("tenant_id", tenant.id).order("created_at", { ascending: false }).limit(8),
        db.from("orders").select("total, status").eq("tenant_id", tenant.id).gte("created_at", since.toISOString()),
        db.from("reservations").select("id", { count: "exact", head: true }).eq("tenant_id", tenant.id).gte("starts_at", since.toISOString()).in("status", ["pending", "confirmed"]),
        db.from("customers").select("id", { count: "exact", head: true }).eq("tenant_id", tenant.id),
        db.from("subscriptions").select("*").eq("tenant_id", tenant.id).maybeSingle(),
        db.from("sites").select("published_at, draft_updated_at").eq("tenant_id", tenant.id).maybeSingle(),
        db.from("reviews").select("id", { count: "exact", head: true }).eq("tenant_id", tenant.id).eq("approved", false),
      ]);
      const valid = (today.data ?? []).filter((o) => o.status !== "cancelled");
      return {
        recent: orders.data ?? [],
        revenue: valid.reduce((s, o) => s + Number(o.total), 0),
        ordersToday: valid.length,
        active: (today.data ?? []).filter((o) => ["received", "preparing", "ready", "out_for_delivery"].includes(o.status)).length,
        reservations: res.count ?? 0,
        customers: cust.count ?? 0,
        sub: sub.data,
        site: site.data,
        pendingReviews: logs.count ?? 0,
      };
    },
    refetchInterval: 15000,
  });

  const tasks = [
    data && data.active > 0 && { text: `${data.active} commande(s) en cours`, to: "orders" },
    data && data.pendingReviews > 0 && { text: `${data.pendingReviews} avis à modérer`, to: "marketing" },
    data && data.site && data.site.published_at && new Date(data.site.draft_updated_at) > new Date(data.site.published_at) && { text: "Modifications du site non publiées", to: "site" },
  ].filter(Boolean) as { text: string; to: string }[];

  return (
    <>
      <PageHeader title={`Bonjour`} desc={`Voici l'activité de ${tenant.name} aujourd'hui.`} actions={<Button asChild variant="outline"><a href={`/s/${tenant.slug}`} target="_blank" rel="noreferrer">Voir le site</a></Button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Chiffre d'affaires du jour" value={formatMoney(data?.revenue ?? 0, tenant.currency)} />
        <Stat label="Commandes du jour" value={data?.ordersToday ?? "—"} hint={`${data?.active ?? 0} en cours`} />
        <Stat label="Réservations à venir" value={data?.reservations ?? "—"} hint="aujourd'hui et après" />
        <Stat label="Clients" value={data?.customers ?? "—"} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <section className="rounded-xl border bg-card p-5 shadow-soft lg:col-span-2">
          <div className="flex items-center justify-between"><h2 className="text-lg font-semibold text-foreground">Activité récente</h2>{can("orders.view") && <Link to="/app/$slug/orders" params={{ slug: tenant.slug }} className="text-sm text-primary">Tout voir</Link>}</div>
          <ul className="mt-4 divide-y">
            {data?.recent.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Aucune commande pour l'instant. Partagez votre site pour recevoir vos premières commandes.</li>}
            {data?.recent.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <div className="min-w-0"><p className="font-medium text-foreground">#{o.number} · {o.customer_name}</p><p className="text-xs text-muted-foreground">{t(`type.${o.type}`)} · {formatDateTime(o.created_at)}</p></div>
                <div className="flex shrink-0 items-center gap-3"><Pill tone={o.status}>{t(`status.${o.status}`)}</Pill><span className="font-medium">{formatMoney(Number(o.total), tenant.currency)}</span></div>
              </li>
            ))}
          </ul>
        </section>
        <div className="space-y-6">
          <section className="rounded-xl border bg-card p-5 shadow-soft">
            <h2 className="text-lg font-semibold text-foreground">Tâches</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {tasks.length === 0 && <li className="text-muted-foreground">Rien à signaler</li>}
              {tasks.map((x) => <li key={x.text}><Link to={`/app/$slug/${x.to}` as "/app/$slug"} params={{ slug: tenant.slug }} className="text-primary">{x.text}</Link></li>)}
            </ul>
          </section>
          <section className="space-y-3 rounded-xl border bg-card p-5 text-sm shadow-soft">
            <h2 className="text-lg font-semibold text-foreground">État</h2>
            <p className="flex justify-between"><span className="text-muted-foreground">Abonnement</span><span className="font-medium">{tenant.plan_code} · {data?.sub?.status === "trialing" ? "essai" : data?.sub?.status ?? "—"}</span></p>
            <p className="flex justify-between"><span className="text-muted-foreground">Site</span><span className="font-medium">{data?.site?.published_at ? "En ligne" : "Non publié"}</span></p>
            <p className="flex justify-between gap-2"><span className="text-muted-foreground">Adresse</span><span className="truncate font-medium">/s/{tenant.slug}</span></p>
            <p className="flex justify-between"><span className="text-muted-foreground">Domaine perso</span><span className="font-medium">Non connecté</span></p>
          </section>
        </div>
      </div>
    </>
  );
}

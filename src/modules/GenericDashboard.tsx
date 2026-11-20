import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ArrowUpRight, Globe, CreditCard, Link2, Receipt } from "lucide-react";
import { db } from "@/lib/db";
import { formatMoney, formatDateTime, statusText, sanitizeTechnicalReferences } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { kindsFor, getKind } from "@/modules/kinds";
import { SECTORS } from "@/modules/registry";

type Row = { id: string; kind: string; title: string; status: string | null; amount: number | null; created_at: string };
type OrderActivity = { id: string; number: number; status: string; created_at: string; customer_name: string | null; payment_method: string | null; payment_status: string | null };
type Activity = { id: string; title: string; kindLabel: string; status: string | null; created_at: string; to: string; icon: typeof Receipt };

/** Sector-aware dashboard for every non-restaurant sector, driven by the record kinds of enabled modules. */
export function GenericDashboard() {
  const { tenant, can } = useTenant();
  const kinds = kindsFor(tenant.sector, tenant.enabled_modules).filter((k) => can(`rec.${k.id}`));
  const allowedKindIds = kinds.map((kind) => kind.id);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["dash", tenant.id, allowedKindIds.join(","), can("orders.view")],
    queryFn: async () => {
      const recQuery = allowedKindIds.length
        ? db.from("records").select("id, kind, title, status, amount, created_at").eq("tenant_id", tenant.id).in("kind", allowedKindIds).order("created_at", { ascending: false }).limit(1000)
        : Promise.resolve({ data: [], error: null });
      const orderQuery = can("orders.view")
        ? db.from("orders").select("id, number, status, created_at, customer_name, payment_method, payment_status").eq("tenant_id", tenant.id).order("created_at", { ascending: false }).limit(100)
        : Promise.resolve({ data: [], error: null });
      const [recs, sub, site, orders] = await Promise.all([
        recQuery,
        db.from("subscriptions").select("*").eq("tenant_id", tenant.id).maybeSingle(),
        db.from("sites").select("published_at").eq("tenant_id", tenant.id).maybeSingle(),
        orderQuery,
      ]);
      if (recs.error) throw recs.error;
      if (sub.error) throw sub.error;
      if (site.error) throw site.error;
      if (orders.error) throw orders.error;
      return {
        recs: (recs.data ?? []) as Row[],
        orders: (orders.data ?? []) as OrderActivity[],
        sub: sub.data,
        site: site.data,
      };
    },
  });
  if (isPending) {
    return (
      <div className="animate-pulse space-y-6" aria-label="Chargement du tableau de bord" aria-busy="true">
        <div className="space-y-2"><div className="h-4 w-28 rounded bg-muted" /><div className="h-8 w-48 rounded bg-muted" /></div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((item) => <div key={item} className="h-24 rounded-2xl border bg-muted/40" />)}</div>
        <div className="grid gap-6 lg:grid-cols-3"><div className="h-72 rounded-2xl border bg-muted/40 lg:col-span-2" /><div className="h-72 rounded-2xl border bg-muted/40" /></div>
      </div>
    );
  }

  if (isError) {
    return (
      <section role="alert" className="mx-auto max-w-xl rounded-2xl border border-destructive/25 bg-card p-6 text-center sm:p-8">
        <h1 className="text-xl font-semibold">Votre tableau de bord n’a pas pu être chargé</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Vos données ne sont pas supprimées. Une vérification des activités, de l’abonnement ou du site a échoué. Réessayez dans un instant.</p>
        <Button className="mt-4" onClick={() => void refetch()}>Réessayer</Button>
      </section>
    );
  }

  const recs = data?.recs ?? [];
  const visibleOrders = (data?.orders ?? []).filter((order) => {
    const method = order.payment_method ?? "cash";
    return method === "cash" || method === "transfer" || order.payment_status === "paid";
  });
  const activities: Activity[] = [
    ...recs.map((row) => {
      const kind = getKind(row.kind);
      return {
        id: `record-${row.id}`, title: row.title, kindLabel: kind?.label ?? row.kind,
        status: row.status ? statusText(row.status, tenant.locale) : null, created_at: row.created_at, to: `/app/${tenant.slug}/m/${row.kind}`,
        icon: (kind?.icon ?? Receipt) as typeof Receipt,
      };
    }),
    ...visibleOrders.map((order) => ({
      id: `order-${order.id}`,
      title: `Commande #${order.number} · ${order.customer_name || "Client"}`,
      kindLabel: "Commande client",
      status: statusText(order.status, tenant.locale),
      created_at: order.created_at,
      to: `/app/${tenant.slug}/orders`,
      icon: Receipt,
    })),
  ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).slice(0, 8);
  const count = (k: string) => recs.filter((r) => r.kind === k).length;
  const revenue = recs.filter((r) => ["payment", "sale"].includes(r.kind) || (r.kind === "invoice" && r.status === "payée") || (r.kind === "fee" && r.status === "payé"))
    .reduce((a, r) => a + Number(r.amount ?? 0), 0);
  const newLeads = recs.filter((r) => ["lead", "appointment", "booking"].includes(r.kind) && r.status === "nouveau");
  const openTasks = recs.filter((r) => r.kind === "task" && r.status !== "terminée");
  const sectorKinds = kinds.filter((k) => k.module === tenant.sector).slice(0, 3);
  const stats: [string, string, string | null][] = [
    ["Chiffre d'affaires", formatMoney(revenue, tenant.currency), can("rec.payment") ? "payment" : null],
    ["Prospects", String(count("lead")), "lead"],
    ...sectorKinds.map((k) => [k.label, String(count(k.id)), k.id] as [string, string, string]),
  ].slice(0, 4) as [string, string, string | null][];
  const sector = SECTORS.find((s) => s.id === tenant.sector)?.name;

  return (
    <div className="animate-rise">
      <p className="text-sm text-muted-foreground">{sector}</p>
      <h1 className="text-3xl font-semibold">Bonjour</h1>
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([k, v, to]) => {
          const inner = <div className="flex min-w-0 items-start justify-between gap-3"><p className="min-w-0 flex-1 text-xs leading-5 text-muted-foreground">{k}</p><p className="shrink-0 text-right text-xl font-semibold tabular-nums sm:text-2xl">{v}</p></div>;
          return to ? <Link key={k} to={`/app/$slug/m/${to}` as "/app/$slug"} params={{ slug: tenant.slug }} className="rounded-2xl border bg-card p-5 transition hover:shadow-soft">{inner}</Link>
            : <div key={k} className="rounded-2xl border bg-card p-5">{inner}</div>;
        })}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border bg-card p-5 lg:col-span-2">
          <h2 className="text-lg font-semibold">Activité récente</h2>
          <ul className="mt-3 divide-y">
            {activities.length === 0 && <li className="py-8 text-center text-sm text-muted-foreground">Aucune activité pour l'instant.</li>}
            {activities.map((activity) => (
              <li key={activity.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <Link to={activity.to as "/app/$slug"} params={{ slug: tenant.slug }} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg hover:text-primary">
                  <activity.icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0"><span className="block truncate font-medium">{sanitizeTechnicalReferences(activity.title, tenant.locale)}</span><span className="block text-xs text-muted-foreground">{activity.kindLabel} · {formatDateTime(activity.created_at)}</span></span>
                </Link>
                {activity.status && <span className="max-w-[35%] shrink-0 truncate rounded-full bg-muted px-2 py-0.5 text-xs">{activity.status}</span>}
              </li>
            ))}
          </ul>
        </section>
        <div className="space-y-6">
          <section className="rounded-2xl border bg-card p-5">
            <h2 className="text-lg font-semibold">Notifications & tâches</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {newLeads.length > 0 && <li>{newLeads.length} nouvelle(s) demande(s) reçue(s) depuis votre site</li>}
              {openTasks.slice(0, 5).map((t) => <li key={t.id} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-foreground" />{t.title}</li>)}
              {newLeads.length === 0 && openTasks.length === 0 && <li className="text-muted-foreground">Rien à signaler.</li>}
            </ul>
          </section>
          <section className="space-y-3 rounded-2xl border bg-card p-5 text-sm">
            <h2 className="text-lg font-semibold">État</h2>
            <p className="flex justify-between"><span className="flex items-center gap-2 text-muted-foreground"><CreditCard className="h-4 w-4" />Abonnement</span><span className="font-medium">{tenant.plan_code} · {statusText(data?.sub?.status, tenant.locale)}</span></p>
            <p className="flex justify-between"><span className="flex items-center gap-2 text-muted-foreground"><Globe className="h-4 w-4" />Site</span><span className="font-medium">{data?.site?.published_at ? "En ligne" : "Non publié"}</span></p>
            <p className="flex justify-between gap-2"><span className="flex items-center gap-2 text-muted-foreground"><Link2 className="h-4 w-4" />Adresse</span><a href={`/s/${tenant.slug}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 truncate font-medium">/s/{tenant.slug}<ArrowUpRight className="h-3 w-3" /></a></p>
            <p className="text-xs text-muted-foreground">Domaine personnalisé : pas encore activé.</p>
          </section>
        </div>
      </div>
    </div>
  );
}

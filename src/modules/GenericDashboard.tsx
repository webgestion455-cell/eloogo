import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Globe, CreditCard, Link2 } from "lucide-react";
import { db } from "@/lib/db";
import { formatMoney, formatDateTime } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { kindsFor, getKind } from "@/modules/kinds";
import { SECTORS } from "@/modules/registry";

type Row = { id: string; kind: string; title: string; status: string | null; amount: number | null; created_at: string };

/** Sector-aware dashboard for every non-restaurant sector, driven by the record kinds of enabled modules. */
export function GenericDashboard() {
  const { tenant, can } = useTenant();
  const kinds = kindsFor(tenant.sector, tenant.enabled_modules).filter((k) => can(`rec.${k.id}`));
  const { data } = useQuery({
    queryKey: ["dash", tenant.id],
    queryFn: async () => {
      const [recs, sub, site] = await Promise.all([
        db.from("records").select("id, kind, title, status, amount, created_at").eq("tenant_id", tenant.id).order("created_at", { ascending: false }).limit(1000),
        db.from("subscriptions").select("*").eq("tenant_id", tenant.id).maybeSingle(),
        db.from("sites").select("published_at").eq("tenant_id", tenant.id).maybeSingle(),
      ]);
      return { recs: (recs.data ?? []) as Row[], sub: sub.data, site: site.data };
    },
  });
  const recs = data?.recs ?? [];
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
      <h1 className="text-3xl font-semibold">Bonjour 👋</h1>
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([k, v, to]) => {
          const inner = <><p className="text-xs text-muted-foreground">{k}</p><p className="mt-2 text-2xl font-semibold">{v}</p></>;
          return to ? <Link key={k} to={`/app/$slug/m/${to}` as "/app/$slug"} params={{ slug: tenant.slug }} className="rounded-2xl border bg-card p-5 transition hover:shadow-soft">{inner}</Link>
            : <div key={k} className="rounded-2xl border bg-card p-5">{inner}</div>;
        })}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border bg-card p-5 lg:col-span-2">
          <h2 className="text-lg font-semibold">Activité récente</h2>
          <ul className="mt-3 divide-y">
            {recs.length === 0 && <li className="py-8 text-center text-sm text-muted-foreground">Aucune activité pour l'instant.</li>}
            {recs.slice(0, 8).map((r) => {
              const k = getKind(r.kind);
              return (
                <li key={r.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="flex min-w-0 items-center gap-3">{k && <k.icon className="h-4 w-4 shrink-0 text-muted-foreground" />}<div className="min-w-0"><p className="truncate font-medium">{r.title}</p><p className="text-xs text-muted-foreground">{k?.label} · {formatDateTime(r.created_at)}</p></div></div>
                  {r.status && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs">{r.status}</span>}
                </li>
              );
            })}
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
            <p className="flex justify-between"><span className="flex items-center gap-2 text-muted-foreground"><CreditCard className="h-4 w-4" />Abonnement</span><span className="font-medium">{tenant.plan_code} · {data?.sub?.status === "trialing" ? "essai" : data?.sub?.status ?? "—"}</span></p>
            <p className="flex justify-between"><span className="flex items-center gap-2 text-muted-foreground"><Globe className="h-4 w-4" />Site</span><span className="font-medium">{data?.site?.published_at ? "En ligne" : "Non publié"}</span></p>
            <p className="flex justify-between gap-2"><span className="flex items-center gap-2 text-muted-foreground"><Link2 className="h-4 w-4" />Adresse</span><a href={`/s/${tenant.slug}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 truncate font-medium">/s/{tenant.slug}<ArrowUpRight className="h-3 w-3" /></a></p>
            <p className="text-xs text-muted-foreground">Domaine personnalisé : pas encore activé.</p>
          </section>
        </div>
      </div>
    </div>
  );
}

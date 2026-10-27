import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { db, friendlyError } from "@/lib/db";
import { t } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { useOrders } from "@/modules/restaurant/useOrders";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/app/$slug/kitchen")({
  head: () => ({ meta: [{ title: "Écran cuisine — ElooGo" }, { name: "description", content: "Commandes à préparer en direct." }, { property: "og:title", content: "Écran cuisine — ElooGo" }, { property: "og:description", content: "Commandes en direct." }] }),
  component: Kitchen,
});

function minutes(d: string) { return Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000)); }

function Kitchen() {
  const { tenant, can } = useTenant();
  const { data } = useOrders(tenant.id, ["received", "preparing"]);
  if (!can("kitchen.view")) return <Forbidden />;
  async function set(id: string, status: string) {
    const { error } = await db.from("orders").update({ status }).eq("id", id);
    if (error) toast.error(friendlyError(error));
  }
  const cols = [{ s: "received", label: "À préparer" }, { s: "preparing", label: "En préparation" }];
  return (
    <>
      <PageHeader title="Écran cuisine" desc="Les nouvelles commandes apparaissent automatiquement." />
      <div className="grid gap-6 lg:grid-cols-2">
        {cols.map((c) => (
          <section key={c.s}>
            <h2 className="mb-3 text-lg font-semibold text-foreground">{c.label} ({data?.filter((o) => o.status === c.s).length ?? 0})</h2>
            <div className="space-y-3">
              {data?.filter((o) => o.status === c.s).slice().reverse().map((o) => (
                <div key={o.id} className={`rounded-xl border-2 bg-card p-4 ${minutes(o.created_at) > 20 ? "border-destructive" : "border-border"}`}>
                  <div className="flex justify-between"><p className="font-display text-xl font-semibold">#{o.number}</p><p className="text-sm text-muted-foreground">{t(`type.${o.type}`)}{o.table_label ? ` · ${o.table_label}` : ""} · {minutes(o.created_at)} min</p></div>
                  <ul className="mt-3 space-y-2">{o.items.map((i, k) => <li key={k} className="flex min-w-0 items-center gap-3 rounded-lg border border-border/60 p-2">
                    {(i.image_url || i.image) ? <img src={i.image_url || i.image || ""} alt={i.name} loading="lazy" decoding="async" className="h-16 w-16 shrink-0 rounded-md border object-cover" /> : <span aria-hidden="true" className="grid h-16 w-16 shrink-0 place-items-center rounded-md border bg-muted text-[10px] text-muted-foreground">Article</span>}
                    <span className="min-w-0 flex-1 break-words text-base leading-snug [overflow-wrap:anywhere]"><b className="text-primary">{i.qty}×</b> {i.name}</span>
                  </li>)}</ul>
                  {o.notes && <p className="mt-2 rounded bg-brass/20 p-2 text-sm">{o.notes}</p>}
                  <Button className="mt-3 w-full" size="lg" onClick={() => set(o.id, c.s === "received" ? "preparing" : "ready")}>{c.s === "received" ? "Commencer" : "Prête"}</Button>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

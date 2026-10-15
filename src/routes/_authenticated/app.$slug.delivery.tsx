import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { formatMoney, t } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { useOrders } from "@/modules/restaurant/useOrders";
import { PageHeader, Pill, Forbidden } from "@/components/PageHeader";
import { LiveMap } from "@/components/LiveMap";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/app/$slug/delivery")({
  head: () => ({ meta: [{ title: "Livraison — ElooGo" }, { name: "description", content: "Zones, livreurs et suivi en direct." }, { property: "og:title", content: "Livraison — ElooGo" }, { property: "og:description", content: "Suivi des livraisons." }] }),
  component: Delivery,
});

function Delivery() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const [zone, setZone] = useState({ name: "", fee: 500, min_order: 0 });
  const [drv, setDrv] = useState({ name: "", phone: "", vehicle: "Moto" });
  const [focus, setFocus] = useState<string | null>(null);
  const { data: live } = useOrders(tenant.id, ["ready", "out_for_delivery"]);
  const deliveries = (live ?? []).filter((o) => o.type === "delivery");
  const { data } = useQuery({
    queryKey: ["delivery", tenant.id],
    queryFn: async () => {
      const [z, d] = await Promise.all([
        db.from("delivery_zones").select("*").eq("tenant_id", tenant.id).order("name"),
        db.from("drivers").select("*").eq("tenant_id", tenant.id).order("created_at"),
      ]);
      return { zones: z.data ?? [], drivers: d.data ?? [] };
    },
  });
  if (!can("delivery.manage")) return <Forbidden />;
  const refresh = () => qc.invalidateQueries({ queryKey: ["delivery", tenant.id] });
  const selected = deliveries.find((o) => o.id === focus) ?? deliveries.find((o) => o.driver_lat);

  async function addZone() {
    if (!zone.name.trim()) return;
    const { error } = await db.from("delivery_zones").insert({ ...zone, tenant_id: tenant.id });
    if (error) return toast.error(friendlyError(error));
    setZone({ name: "", fee: 500, min_order: 0 }); refresh();
  }
  async function addDriver() {
    if (!drv.name.trim()) return;
    const { error } = await db.from("drivers").insert({ ...drv, tenant_id: tenant.id });
    if (error) return toast.error(friendlyError(error));
    setDrv({ name: "", phone: "", vehicle: "Moto" }); refresh();
  }

  return (
    <>
      <PageHeader title="Livraison" desc="Suivez vos livreurs en direct et gérez vos zones." />
      <section className="min-w-0 rounded-xl border bg-card p-5 shadow-soft">
        <h2 className="text-lg font-semibold text-foreground">Livraisons en cours ({deliveries.length})</h2>
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <ul className="space-y-2 lg:col-span-1">
            {deliveries.length === 0 && <li className="text-sm text-muted-foreground">Aucune livraison en cours.</li>}
            {deliveries.map((o) => (
              <li key={o.id}>
                <button onClick={() => setFocus(o.id)} className={`w-full rounded-lg border p-3 text-left text-sm ${selected?.id === o.id ? "border-primary" : ""}`}>
                  <div className="flex justify-between"><span className="font-medium">#{o.number} · {o.customer_name}</span><Pill tone={o.status}>{t(`status.${o.status}`)}</Pill></div>
                  <p className="mt-1 truncate text-xs text-muted-foreground">{o.delivery_address}</p>
                  <p className="text-xs text-muted-foreground">{data?.drivers.find((d) => d.id === o.driver_id)?.name ?? "Aucun livreur"} · {o.driver_updated_at ? `position ${new Date(o.driver_updated_at).toLocaleTimeString("fr-FR")}` : "position inconnue"}</p>
                </button>
              </li>
            ))}
          </ul>
          <div className="lg:col-span-2">
            <LiveMap key={selected?.id ?? "none"} className="h-80 w-full overflow-hidden rounded-xl border md:h-96"
              driver={selected?.driver_lat ? [selected.driver_lat, selected.driver_lng!] : null}
              dest={selected?.dest_lat ? [selected.dest_lat, selected.dest_lng!] : null}
              path={selected?.driver_path} />
          </div>
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border bg-card p-5 shadow-soft">
          <h2 className="text-lg font-semibold text-foreground">Zones & frais</h2>
          <ul className="mt-3 divide-y text-sm">
            {data?.zones.map((z) => (
              <li key={z.id} className="flex items-center justify-between py-2"><span>{z.name}</span><span className="flex items-center gap-3 text-muted-foreground">{formatMoney(Number(z.fee), tenant.currency)} · min {formatMoney(Number(z.min_order), tenant.currency)}<button onClick={async () => { await db.from("delivery_zones").delete().eq("id", z.id); refresh(); }} aria-label="Supprimer"><Trash2 className="h-4 w-4" /></button></span></li>
            ))}
          </ul>
          <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_90px_90px_auto]">
            <Input placeholder="Nom de zone" value={zone.name} onChange={(e) => setZone({ ...zone, name: e.target.value })} />
            <Input type="number" title="Frais" value={zone.fee} onChange={(e) => setZone({ ...zone, fee: Number(e.target.value) })} />
            <Input type="number" title="Minimum" value={zone.min_order} onChange={(e) => setZone({ ...zone, min_order: Number(e.target.value) })} />
            <Button onClick={addZone}>+</Button>
          </div>
        </section>
        <section className="rounded-xl border bg-card p-5 shadow-soft">
          <h2 className="text-lg font-semibold text-foreground">Livreurs</h2>
          <p className="mt-1 text-xs text-muted-foreground">Pour qu'un livreur partage sa position depuis son téléphone, invitez-le avec le rôle « Livreur » dans Équipe.</p>
          <ul className="mt-3 divide-y text-sm">
            {data?.drivers.map((d) => (
              <li key={d.id} className="flex items-center justify-between py-2"><span>{d.name} <span className="text-muted-foreground">· {d.vehicle ?? ""} {d.phone ?? ""}</span></span><span className="flex items-center gap-3 text-xs text-muted-foreground">{d.user_id ? "Appli connectée" : "Sans compte"}<button onClick={async () => { await db.from("drivers").delete().eq("id", d.id); refresh(); }} aria-label="Supprimer"><Trash2 className="h-4 w-4" /></button></span></li>
            ))}
          </ul>
          <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <Input placeholder="Nom" value={drv.name} onChange={(e) => setDrv({ ...drv, name: e.target.value })} />
            <Input placeholder="Téléphone" value={drv.phone} onChange={(e) => setDrv({ ...drv, phone: e.target.value })} />
            <Button onClick={addDriver}>+</Button>
          </div>
        </section>
      </div>
    </>
  );
}

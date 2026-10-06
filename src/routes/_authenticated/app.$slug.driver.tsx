import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Phone, MapPin } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { formatMoney, t } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import type { Order } from "@/modules/restaurant/useOrders";
import { PageHeader, Pill, Forbidden } from "@/components/PageHeader";
import { LiveMap } from "@/components/LiveMap";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/app/$slug/driver")({
  head: () => ({ meta: [{ title: "Mes livraisons — Vitrelo" }, { name: "description", content: "Espace livreur." }, { property: "og:title", content: "Mes livraisons — Vitrelo" }, { property: "og:description", content: "Espace livreur." }] }),
  component: Driver,
});

function Driver() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const [sharing, setSharing] = useState<string | null>(null);
  const [pos, setPos] = useState<[number, number] | null>(null);
  const watch = useRef<number | null>(null);
  const last = useRef(0);
  const { data } = useQuery({
    queryKey: ["my-deliveries", tenant.id],
    queryFn: async () => ((await db.rpc("my_driver_orders")).data ?? []) as Order[],
    refetchInterval: 10000,
  });

  useEffect(() => () => { if (watch.current !== null) navigator.geolocation.clearWatch(watch.current); }, []);
  if (!can("delivery.drive") && !can("delivery.manage")) return <Forbidden />;

  function start(o: Order) {
    if (!("geolocation" in navigator)) return toast.error("La géolocalisation n'est pas disponible sur cet appareil.");
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    db.rpc("driver_set_status", { p_order: o.id, p_status: "out_for_delivery" }).then(({ error }) => error && toast.error(friendlyError(error)));
    setSharing(o.id);
    watch.current = navigator.geolocation.watchPosition(
      async (p) => {
        const ll: [number, number] = [p.coords.latitude, p.coords.longitude];
        setPos(ll);
        if (Date.now() - last.current < 4000) return;
        last.current = Date.now();
        const { error } = await db.rpc("update_driver_location", { p_order: o.id, p_lat: ll[0], p_lng: ll[1] });
        if (error) toast.error(friendlyError(error));
      },
      () => toast.error("Autorisez l'accès à votre position pour partager le trajet."),
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 },
    );
  }
  async function delivered(o: Order) {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null; setSharing(null);
    const { error } = await db.rpc("driver_set_status", { p_order: o.id, p_status: "delivered" });
    if (error) return toast.error(friendlyError(error));
    toast.success("Livraison terminée"); qc.invalidateQueries({ queryKey: ["my-deliveries", tenant.id] });
  }

  return (
    <>
      <PageHeader title="Mes livraisons" desc="Gardez cette page ouverte pendant la course : le client voit votre position en direct." />
      <div className="space-y-4">
        {data?.length === 0 && <p className="text-muted-foreground">Aucune livraison assignée pour le moment.</p>}
        {data?.map((o) => (
          <div key={o.id} className="rounded-xl border bg-card p-4 shadow-soft">
            <div className="flex justify-between gap-2"><p className="font-semibold">#{o.number} · {o.customer_name}</p><Pill tone={o.status}>{t(`status.${o.status}`)}</Pill></div>
            <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="h-4 w-4" />{o.delivery_address}</p>
            <p className="text-sm text-muted-foreground">À encaisser : <b className="text-foreground">{formatMoney(Number(o.total), tenant.currency)}</b></p>
            {sharing === o.id && <LiveMap className="mt-3 h-64 w-full overflow-hidden rounded-xl border" driver={pos} dest={o.dest_lat ? [o.dest_lat, o.dest_lng!] : null} />}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button asChild variant="outline"><a href={`tel:${o.customer_phone}`}><Phone className="mr-2 h-4 w-4" />Appeler</a></Button>
              {o.dest_lat && <Button asChild variant="outline"><a target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/directions?route=${pos ? `${pos[0]},${pos[1]}` : ""};${o.dest_lat},${o.dest_lng}`}>Itinéraire</a></Button>}
              {sharing === o.id ? <Button onClick={() => delivered(o)}>Marquer livrée</Button> : <Button onClick={() => start(o)}>Démarrer la course</Button>}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

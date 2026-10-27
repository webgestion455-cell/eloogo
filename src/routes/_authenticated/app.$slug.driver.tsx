import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Phone, MessageCircle, MapPin, Navigation, Clock, Route as RouteIcon, Loader2, CheckCircle2, History } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { resolveOrderDestination } from "@/lib/order-checkout.functions";
import { formatMoney, t } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import type { Order } from "@/modules/restaurant/useOrders";
import { PageHeader, Pill, Forbidden } from "@/components/PageHeader";
import { LiveMap, type RouteInfo } from "@/components/LiveMap";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/app/$slug/driver")({
  head: () => ({ meta: [{ title: "Mes livraisons — ElooGo" }, { name: "description", content: "Espace livreur." }, { property: "og:title", content: "Mes livraisons — ElooGo" }, { property: "og:description", content: "Espace livreur." }] }),
  component: Driver,
});

function Driver() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const [sharing, setSharing] = useState<string | null>(null);
  const [starting, setStarting] = useState<string | null>(null);
  const [finishing, setFinishing] = useState<string | null>(null);
  const [paying, setPaying] = useState<string | null>(null);
  const [view, setView] = useState<"active" | "history">("active");
  const [pos, setPos] = useState<[number, number] | null>(null);
  const [routeInfo, setRouteInfo] = useState<Record<string, RouteInfo | null>>({});
  const watch = useRef<number | null>(null);
  const startingRef = useRef<string | null>(null);
  const last = useRef(0);
  const { data } = useQuery({
    queryKey: ["my-deliveries", tenant.id],
    queryFn: async () => ((await db.rpc("my_driver_orders")).data ?? []) as Order[],
    refetchInterval: 10000,
  });

  useEffect(() => () => { if (watch.current !== null) navigator.geolocation.clearWatch(watch.current); }, []);
  if (!can("delivery.drive") && !can("delivery.manage")) return <Forbidden />;

  async function start(o: Order) {
    if (startingRef.current === o.id) return;
    if (!("geolocation" in navigator)) {
      toast.error("La géolocalisation n'est pas disponible sur cet appareil.");
      return;
    }
    startingRef.current = o.id;
    setStarting(o.id);
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    try {
      // Obtenir une première position avant de faire passer la commande en course.
      const first = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          maximumAge: 3000,
          timeout: 15000,
        }),
      );
      const ll: [number, number] = [first.coords.latitude, first.coords.longitude];
      if (o.dest_lat == null || o.dest_lng == null) {
        try {
          const destination = await resolveOrderDestination({
            data: { orderId: o.id, trackingToken: o.tracking_token },
          });
          if (destination.ok) {
            // Rafraîchit la commande pour afficher la destination géocodée sur la carte.
            await qc.invalidateQueries({ queryKey: ["my-deliveries", tenant.id] });
          }
        } catch (error) {
          // Le GPS et Google Maps restent utilisables même si le géocodeur est indisponible.
          console.warn("La destination n'a pas pu être localisée automatiquement :", error);
        }
      }
      if (o.status !== "out_for_delivery") {
        const { error } = await db.rpc("driver_set_status", { p_order: o.id, p_status: "out_for_delivery" });
        if (error) throw error;
      }
      const { error: locationError } = await db.rpc("update_driver_location", { p_order: o.id, p_lat: ll[0], p_lng: ll[1] });
      if (locationError) throw locationError;

      setPos(ll);
      setSharing(o.id);
      setRouteInfo((current) => ({ ...current, [o.id]: null }));
      last.current = Date.now();
      qc.invalidateQueries({ queryKey: ["my-deliveries", tenant.id] });
      qc.invalidateQueries({ queryKey: ["orders", tenant.id] });

      watch.current = navigator.geolocation.watchPosition(
        async (p) => {
          const current: [number, number] = [p.coords.latitude, p.coords.longitude];
          setPos(current);
          if (Date.now() - last.current < 4000) return;
          last.current = Date.now();
          const { error } = await db.rpc("update_driver_location", { p_order: o.id, p_lat: current[0], p_lng: current[1] });
          if (error) console.error("Mise à jour de position impossible :", error);
        },
        (error) => {
          console.warn("Suivi GPS interrompu :", error.message);
          toast.error("Le suivi GPS est interrompu. Vérifiez les autorisations de localisation de votre téléphone.");
        },
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 },
      );
      toast.success(o.status === "out_for_delivery" ? "Suivi GPS repris." : "Course démarrée. Le client voit maintenant votre position.");
    } catch (error) {
      console.error("Impossible de démarrer la course :", error);
      const geolocationError = typeof error === "object" && error !== null && "code" in error;
      toast.error(geolocationError
        ? "Autorisez la localisation précise dans les réglages de votre téléphone pour démarrer le suivi."
        : friendlyError(error));
    } finally {
      startingRef.current = null;
      setStarting(null);
    }
  }
  async function delivered(o: Order) {
    if (finishing === o.id) return;
    if (["cash", "espèces", "especes"].includes((o.payment_method ?? "").toLowerCase()) && o.payment_status !== "paid") {
      toast.error("Confirmez d'abord l'argent reçu en espèces avant de terminer la livraison.");
      return;
    }
    setFinishing(o.id);
    try {
      const { error } = await db.rpc("driver_set_status", { p_order: o.id, p_status: "delivered" });
      if (error) throw error;
      if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
      watch.current = null; setSharing(null);
      toast.success("Livraison terminée. Elle figure maintenant dans votre historique.");
      setView("history");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["my-deliveries", tenant.id] }),
        qc.invalidateQueries({ queryKey: ["orders", tenant.id] }),
      ]);
    } catch (error) {
      toast.error(friendlyError(error));
    } finally {
      setFinishing(null);
    }
  }

  async function confirmCashPayment(o: Order) {
    if (paying === o.id) return;
    setPaying(o.id);
    try {
      const { error } = await (db as any).rpc("driver_confirm_cash_payment", { p_order: o.id });
      if (error) throw error;
      toast.success("Paiement en espèces confirmé. L'entreprise et le client verront le statut mis à jour.");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["my-deliveries", tenant.id] }),
        qc.invalidateQueries({ queryKey: ["orders", tenant.id] }),
      ]);
    } catch (error) {
      toast.error(friendlyError(error));
    } finally {
      setPaying(null);
    }
  }

  const activeOrders = (data ?? []).filter((order) => ["ready", "out_for_delivery"].includes(order.status));
  const historyOrders = (data ?? []).filter((order) => order.status === "delivered");
  const visibleOrders = view === "active" ? activeOrders : historyOrders;

  return (
    <>
      <PageHeader title="Mes livraisons" desc="Suivez vos courses, confirmez les paiements en espèces et consultez votre historique." />
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2 rounded-xl border bg-card p-2">
          <Button variant={view === "active" ? "default" : "ghost"} onClick={() => setView("active")} className="flex-1 sm:flex-none">En cours <span className="ml-2 rounded-full bg-background/20 px-2 py-0.5 text-xs">{activeOrders.length}</span></Button>
          <Button variant={view === "history" ? "default" : "ghost"} onClick={() => setView("history")} className="flex-1 sm:flex-none"><History className="mr-2 h-4 w-4" />Historique <span className="ml-2 rounded-full bg-background/20 px-2 py-0.5 text-xs">{historyOrders.length}</span></Button>
        </div>
        {visibleOrders.length === 0 && <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{view === "history" ? "Vos livraisons terminées apparaîtront ici." : "Aucune livraison assignée pour le moment."}</div>}
        {visibleOrders.map((o) => (
          <div key={o.id} className="rounded-xl border bg-card p-4 shadow-soft">
            <div className="flex justify-between gap-2"><p className="font-semibold">#{o.number} · {o.customer_name}</p><Pill tone={o.status}>{t(`status.${o.status}`)}</Pill></div>
            <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="h-4 w-4" />{o.delivery_address}</p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2">
              <p className="text-sm text-muted-foreground">{o.payment_status === "paid" ? "Paiement reçu" : "À encaisser"} : <b className="text-foreground">{formatMoney(Number(o.total), tenant.currency)}</b></p>
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${o.payment_status === "paid" ? "bg-emerald-500/10 text-emerald-700" : "bg-amber-500/10 text-amber-800"}`}>{o.payment_status === "paid" ? "Réglé" : (o.payment_method === "cash" || o.payment_method === "espèces" ? "Espèces à recevoir" : "Paiement en attente")}</span>
            </div>
            {o.status === "out_for_delivery" && (
              <div className="isolate mt-3 overflow-hidden rounded-xl border">
                <LiveMap
                  className="h-64 w-full"
                  driver={pos ?? (o.driver_lat != null && o.driver_lng != null ? [o.driver_lat, o.driver_lng] : null)}
                  dest={o.dest_lat != null && o.dest_lng != null ? [o.dest_lat, o.dest_lng] : null}
                  path={o.driver_path}
                  onRoute={(info) => setRouteInfo((current) => ({ ...current, [o.id]: info }))}
                />
                <div className="flex flex-wrap items-center gap-3 bg-muted/30 px-3 py-2 text-sm">
                  {routeInfo[o.id] && <span className="inline-flex items-center gap-1.5"><RouteIcon className="h-4 w-4" />{routeInfo[o.id]!.km.toFixed(1)} km</span>}
                  {routeInfo[o.id] && <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4" />Environ {routeInfo[o.id]!.minutes} min</span>}
                  <span className="ml-auto text-xs text-muted-foreground">{sharing === o.id ? "GPS actif" : o.driver_updated_at ? "Dernière position enregistrée" : "GPS à reprendre"}</span>
                </div>
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button asChild variant="outline"><a href={`tel:${o.customer_phone}`}><Phone className="mr-2 h-4 w-4" />Appeler le client</a></Button>
              {o.customer_phone && <Button asChild variant="outline" className="border-emerald-600/25 text-emerald-700 hover:bg-emerald-600/10 dark:text-emerald-300"><a href={`https://wa.me/${o.customer_phone.replace(/[^0-9]/g, "")}`} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-2 h-4 w-4" />WhatsApp client</a></Button>}
              <Button asChild variant="outline">
                <a
                  target="_blank"
                  rel="noreferrer"
                  href={`https://www.google.com/maps/dir/?api=1&destination=${o.dest_lat != null && o.dest_lng != null ? `${o.dest_lat},${o.dest_lng}` : encodeURIComponent(o.delivery_address ?? "")}${pos ? `&origin=${pos[0]},${pos[1]}` : o.driver_lat != null && o.driver_lng != null ? `&origin=${o.driver_lat},${o.driver_lng}` : ""}&travelmode=driving`}
                >
                  <Navigation className="mr-2 h-4 w-4" />Ouvrir dans Google Maps
                </a>
              </Button>
              {view === "active" && (
                <>
                  {o.status === "out_for_delivery" && ["cash", "espèces", "especes"].includes((o.payment_method ?? "").toLowerCase()) && o.payment_status !== "paid" && (
                    <Button onClick={() => confirmCashPayment(o)} disabled={paying === o.id || finishing === o.id} className="min-w-48">
                      {paying === o.id ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Confirmation…</> : <><CheckCircle2 className="mr-2 h-4 w-4" />Confirmer l'argent reçu</>}
                    </Button>
                  )}
                  {o.status === "out_for_delivery" ? (
                    <>
                      {sharing !== o.id && <Button variant="outline" onClick={() => start(o)} disabled={starting === o.id || finishing === o.id}>{starting === o.id ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Connexion GPS…</> : "Reprendre le suivi GPS"}</Button>}
                      <Button onClick={() => delivered(o)} disabled={finishing === o.id || starting === o.id || paying === o.id}>
                        {finishing === o.id ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Finalisation…</> : "Marquer livrée"}
                      </Button>
                    </>
                  ) : <Button onClick={() => start(o)} disabled={starting === o.id || finishing === o.id}>
                    {starting === o.id ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Démarrage de la course…</> : "Démarrer la course"}
                  </Button>}
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

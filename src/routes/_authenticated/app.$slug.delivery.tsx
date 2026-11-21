import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Trash2, Camera, LoaderCircle, UserRound } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { formatMoney, t } from "@/lib/i18n";
import { useTenant } from "@/modules/tenant-context";
import { useOrders } from "@/modules/restaurant/useOrders";
import { PageHeader, Pill, Forbidden } from "@/components/PageHeader";
import { LiveMap } from "@/components/LiveMap";
import { SmartDeliveryMap } from "@/components/delivery/SmartDeliveryMap";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/app/$slug/delivery")({
  head: () => ({ meta: [{ title: "Livraison — ElooGo" }, { name: "description", content: "Zones, livreurs et suivi en direct." }, { property: "og:title", content: "Livraison — ElooGo" }, { property: "og:description", content: "Suivi des livraisons." }] }),
  component: Delivery,
});

type DriverProfile = { id: string; name: string; phone?: string | null; vehicle?: string | null; user_id?: string | null; avatar_path?: string | null };

function Delivery() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const [zone, setZone] = useState({ name: "", fee: 500, min_order: 0 });
  const [drv, setDrv] = useState({ name: "", phone: "", vehicle: "Moto" });
  const [avatarBusy, setAvatarBusy] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [pricing, setPricing] = useState({
    base_fee: "", cost_per_km: "", cost_per_minute: "", margin_percent: "0",
    minimum_fee: "0", maximum_fee: "", free_delivery_min_order: "", use_fuel_observation: false, fuel_type: "gasoline", fuel_consumption_l_per_100km: "", maintenance_cost_per_km: "0", default_vehicle: "car", management_mode: "automatic",
  });
  const [pricingBusy, setPricingBusy] = useState(false);
  const { data: live } = useOrders(tenant.id, ["ready", "out_for_delivery"]);
  const deliveries = (live ?? []).filter((o) => o.type === "delivery");
  const { data } = useQuery({
    queryKey: ["delivery", tenant.id],
    queryFn: async () => {
      const [z, d, p, q] = await Promise.all([
        db.from("delivery_zones").select("*").eq("tenant_id", tenant.id).order("name"),
        db.from("drivers").select("*").eq("tenant_id", tenant.id).order("created_at"),
        (db as any).from("delivery_profiles").select("*").eq("tenant_id", tenant.id).maybeSingle(),
        (db as any).from("delivery_quotes")
          .select("id,destination_lat,destination_lng,created_at,route_distance_m,route_duration_s,final_fee,currency")
          .eq("tenant_id", tenant.id).order("created_at", { ascending: false }).limit(20),
      ]);
      return { zones: z.data ?? [], drivers: (d.data ?? []) as unknown as DriverProfile[], profile: p.data ?? null, quotes: q.data ?? [] };
    },
  });
  useEffect(() => {
    const config = (data?.profile?.pricing_config ?? {}) as Record<string, unknown>;
    if (!data?.profile) return;
    setPricing({
      base_fee: config.base_fee == null ? "" : String(config.base_fee),
      cost_per_km: config.cost_per_km == null ? "" : String(config.cost_per_km),
      cost_per_minute: config.cost_per_minute == null ? "" : String(config.cost_per_minute),
      margin_percent: config.margin_percent == null ? "0" : String(config.margin_percent),
      minimum_fee: config.minimum_fee == null ? "0" : String(config.minimum_fee),
      maximum_fee: config.maximum_fee == null ? "" : String(config.maximum_fee),
      free_delivery_min_order: config.free_delivery_min_order == null ? "" : String(config.free_delivery_min_order),
      use_fuel_observation: config.use_fuel_observation === true,
      fuel_type: String(config.fuel_type ?? "gasoline"),
      fuel_consumption_l_per_100km: config.fuel_consumption_l_per_100km == null ? "" : String(config.fuel_consumption_l_per_100km),
      maintenance_cost_per_km: config.maintenance_cost_per_km == null ? "0" : String(config.maintenance_cost_per_km),
      default_vehicle: String(data.profile.default_vehicle ?? "car"),
      management_mode: String(data.profile.management_mode ?? "automatic"),
    });
  }, [data?.profile]);

  if (!can("delivery.manage")) return <Forbidden />;
  const refresh = () => qc.invalidateQueries({ queryKey: ["delivery", tenant.id] });
  async function saveSmartDelivery() {
    if (!data?.profile) return toast.error("La configuration de livraison n'est pas encore initialisée.");
    if ([pricing.base_fee, pricing.cost_per_minute].some((value) => value.trim() === "")
      || (!pricing.use_fuel_observation && pricing.cost_per_km.trim() === "")) {
      return toast.error("Renseignez le forfait de base, le coût par minute et un coût kilométrique vérifié ou une source carburant.");
    }
    if (pricing.use_fuel_observation && pricing.fuel_consumption_l_per_100km.trim() === "") {
      return toast.error("Renseignez la consommation du véhicule pour utiliser les prix de carburant vérifiés.");
    }
    const numbers = [
      pricing.base_fee, pricing.cost_per_minute, pricing.margin_percent, pricing.minimum_fee,
      ...(pricing.use_fuel_observation ? [pricing.fuel_consumption_l_per_100km, pricing.maintenance_cost_per_km] : [pricing.cost_per_km]),
    ].map(Number);
    if (numbers.some((value) => !Number.isFinite(value) || value < 0)
      || Number(pricing.margin_percent) > 100
      || (pricing.use_fuel_observation && Number(pricing.fuel_consumption_l_per_100km) <= 0)
      || (pricing.maximum_fee.trim() && (!Number.isFinite(Number(pricing.maximum_fee)) || Number(pricing.maximum_fee) < Number(pricing.minimum_fee)))) {
      return toast.error("Vérifiez les montants, limites et pourcentages saisis.");
    }
    setPricingBusy(true);
    try {
      const pricingConfig = {
        base_fee: Number(pricing.base_fee),
        cost_per_km: pricing.use_fuel_observation ? null : Number(pricing.cost_per_km),
        use_fuel_observation: pricing.use_fuel_observation,
        fuel_type: pricing.fuel_type,
        fuel_consumption_l_per_100km: pricing.use_fuel_observation ? Number(pricing.fuel_consumption_l_per_100km) : null,
        maintenance_cost_per_km: pricing.use_fuel_observation ? Number(pricing.maintenance_cost_per_km) : null,
        cost_per_minute: Number(pricing.cost_per_minute),
        margin_percent: Number(pricing.margin_percent),
        minimum_fee: Number(pricing.minimum_fee),
        maximum_fee: pricing.maximum_fee.trim() ? Number(pricing.maximum_fee) : null,
        free_delivery_min_order: pricing.free_delivery_min_order.trim() ? Number(pricing.free_delivery_min_order) : null,
      };
      if (pricing.free_delivery_min_order.trim() && (!Number.isFinite(Number(pricing.free_delivery_min_order)) || Number(pricing.free_delivery_min_order) < 0)) {
        setPricingBusy(false);
        return toast.error("Seuil de livraison gratuite invalide.");
      }
      const { error } = await (db as any).rpc("save_smart_delivery_settings", {
        p_tenant_id: tenant.id,
        p_pricing_config: pricingConfig,
        p_management_mode: pricing.management_mode,
        p_default_vehicle: pricing.default_vehicle,
      });
      if (error) throw error;
      toast.success(pricing.management_mode === "semi_automatic" ? "Proposition tarifaire enregistrée. Validez-la pour appliquer les nouveaux tarifs." : "Paramètres Smart Delivery enregistrés. Le moteur va actualiser les zones et tarifs.");
      await refresh();
    } catch (error) {
      toast.error(friendlyError(error));
    } finally {
      setPricingBusy(false);
    }
  }
  async function requestDeliveryRefresh() {
    const { error } = await (db as any).rpc("request_smart_delivery_refresh", { p_tenant_id: tenant.id });
    if (error) return toast.error(friendlyError(error));
    toast.success("Actualisation de la configuration ajoutée à la file de traitement.");
  }
  async function approveDeliveryPricing() {
    const { error } = await (db as any).rpc("approve_smart_delivery_pricing", { p_tenant_id: tenant.id });
    if (error) return toast.error(friendlyError(error));
    toast.success("Les nouveaux tarifs ont été approuvés et seront recalculés.");
    await refresh();
  }
  const selected = deliveries.find((o) => o.id === focus) ?? deliveries.find((o) => o.driver_lat);

  async function addZone() {
    if (!zone.name.trim()) return;
    const { error } = await db.from("delivery_zones").insert({ ...zone, tenant_id: tenant.id });
    if (error) return toast.error(friendlyError(error));
    setZone({ name: "", fee: 500, min_order: 0 }); refresh();
  }
  function driverAvatarUrl(path?: string | null) {
    return path ? db.storage.from("driver-avatars").getPublicUrl(path).data.publicUrl : null;
  }

  async function uploadDriverAvatar(driver: { id: string; avatar_path?: string | null }, file: File) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return toast.error("Choisissez une image JPG, PNG ou WebP.");
    if (file.size > 3 * 1024 * 1024) return toast.error("La photo doit peser 3 Mo maximum.");
    setAvatarBusy(driver.id);
    const extension = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = tenant.id + "/" + driver.id + "/" + crypto.randomUUID() + "." + extension;
    try {
      const { error: uploadError } = await db.storage.from("driver-avatars").upload(path, file, { contentType: file.type, cacheControl: "3600", upsert: false });
      if (uploadError) throw uploadError;
      const { error: updateError } = await (db as any).from("drivers").update({ avatar_path: path }).eq("id", driver.id).eq("tenant_id", tenant.id);
      if (updateError) { await db.storage.from("driver-avatars").remove([path]); throw updateError; }
      if (driver.avatar_path) await db.storage.from("driver-avatars").remove([driver.avatar_path]);
      toast.success("Photo du coursier mise à jour.");
      await refresh();
    } catch (error) {
      toast.error(friendlyError(error));
    } finally {
      setAvatarBusy(null);
    }
  }

  async function addDriver() {
    if (!drv.name.trim()) return;
    const { error } = await db.from("drivers").insert({ ...drv, tenant_id: tenant.id });
    if (error) return toast.error(friendlyError(error));
    setDrv({ name: "", phone: "", vehicle: "Moto" }); refresh();
  }

  return (
    <>
      <PageHeader title="Smart Delivery" desc="Livraison intelligente, tarification et suivi des coursiers." />
      <section className="min-w-0 rounded-xl border bg-card p-5 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-foreground">Moteur intelligent de livraison</h2>
            <p className="mt-1 text-xs text-muted-foreground">Les distances, durées et zones de couverture sont des estimations locales gratuites, pas des itinéraires routiers exacts. Les paramètres de coûts restent ceux de votre entreprise.</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${data?.profile?.status === "ready" ? "bg-emerald-500/10 text-emerald-700" : "bg-amber-500/10 text-amber-700"}`}>
            {data?.profile?.status === "ready" ? "Opérationnel" : data?.profile?.status === "queued" || data?.profile?.status === "initializing" ? "Initialisation" : data?.profile?.status === "degraded" ? "Fonctionnement dégradé" : "Configuration requise"}
          </span>
        </div>
        {data?.profile?.provider_status !== "healthy" && (
          <p role="status" className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-relaxed text-muted-foreground">
            Le profil de livraison est en cours de préparation ou nécessite vos paramètres tarifaires. Le calcul local est gratuit ; aucun abonnement ni clé API n'est requis.
          </p>
        )}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1"><label className="text-xs font-medium">Forfait de base ({tenant.currency})</label><Input type="number" min="0" step="any" value={pricing.base_fee} onChange={(e) => setPricing({ ...pricing, base_fee: e.target.value })} placeholder="0" /></div>
          {!pricing.use_fuel_observation && <div className="space-y-1"><label className="text-xs font-medium">Coût total par km ({tenant.currency})</label><Input type="number" min="0" step="any" value={pricing.cost_per_km} onChange={(e) => setPricing({ ...pricing, cost_per_km: e.target.value })} placeholder="Coût vérifié par km" /></div>}
          <div className="space-y-1"><label className="text-xs font-medium">Coût opérationnel par minute ({tenant.currency})</label><Input type="number" min="0" step="any" value={pricing.cost_per_minute} onChange={(e) => setPricing({ ...pricing, cost_per_minute: e.target.value })} placeholder="0" /></div>
          <div className="space-y-1"><label className="text-xs font-medium">Marge commerciale (%)</label><Input type="number" min="0" max="100" step="any" value={pricing.margin_percent} onChange={(e) => setPricing({ ...pricing, margin_percent: e.target.value })} /></div>
          <div className="space-y-1"><label className="text-xs font-medium">Tarif minimum ({tenant.currency})</label><Input type="number" min="0" step="any" value={pricing.minimum_fee} onChange={(e) => setPricing({ ...pricing, minimum_fee: e.target.value })} /></div>
          <div className="space-y-1"><label className="text-xs font-medium">Tarif maximum ({tenant.currency})</label><Input type="number" min="0" step="any" value={pricing.maximum_fee} onChange={(e) => setPricing({ ...pricing, maximum_fee: e.target.value })} placeholder="Sans plafond" /></div>
          <div className="space-y-1"><label className="text-xs font-medium">Livraison gratuite à partir de ({tenant.currency})</label><Input type="number" min="0" step="any" value={pricing.free_delivery_min_order} onChange={(e) => setPricing({ ...pricing, free_delivery_min_order: e.target.value })} placeholder="Désactivée" /></div>
          <div className="flex items-center gap-2 rounded-lg border px-3 py-2 sm:col-span-2"><input type="checkbox" id="use-fuel-observation" checked={pricing.use_fuel_observation} onChange={(e) => setPricing({ ...pricing, use_fuel_observation: e.target.checked })} /><label htmlFor="use-fuel-observation" className="text-xs">Calculer le carburant à partir d'une donnée nationale vérifiée</label></div>
          {pricing.use_fuel_observation && <>
            <div className="space-y-1"><label className="text-xs font-medium">Type de carburant</label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={pricing.fuel_type} onChange={(e) => setPricing({ ...pricing, fuel_type: e.target.value })}><option value="gasoline">Essence</option><option value="diesel">Gasoil / diesel</option></select></div>
            <div className="space-y-1"><label className="text-xs font-medium">Consommation (L / 100 km)</label><Input type="number" min="0.1" step="any" value={pricing.fuel_consumption_l_per_100km} onChange={(e) => setPricing({ ...pricing, fuel_consumption_l_per_100km: e.target.value })} placeholder="Selon le véhicule" /></div>
            <div className="space-y-1"><label className="text-xs font-medium">Entretien par km ({tenant.currency})</label><Input type="number" min="0" step="any" value={pricing.maintenance_cost_per_km} onChange={(e) => setPricing({ ...pricing, maintenance_cost_per_km: e.target.value })} /></div>
          </>}
          <div className="space-y-1"><label className="text-xs font-medium">Moyen de transport</label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={pricing.default_vehicle} onChange={(e) => setPricing({ ...pricing, default_vehicle: e.target.value })}><option value="scooter">Moto / scooter</option><option value="car">Voiture</option><option value="bike">Vélo</option><option value="small_truck">Véhicule utilitaire</option></select></div>
          <div className="space-y-1"><label className="text-xs font-medium">Gestion des tarifs</label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={pricing.management_mode} onChange={(e) => setPricing({ ...pricing, management_mode: e.target.value })}><option value="automatic">Automatique</option><option value="semi_automatic">Semi-automatique</option><option value="manual">Manuelle</option></select></div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={saveSmartDelivery} disabled={pricingBusy || !data?.profile}>{pricingBusy ? "Enregistrement…" : "Enregistrer les paramètres"}</Button>
          <Button variant="outline" onClick={requestDeliveryRefresh} disabled={!data?.profile}>Relancer l'initialisation</Button>
          {data?.profile?.pending_pricing_config && <Button variant="secondary" onClick={approveDeliveryPricing}>Approuver la proposition tarifaire</Button>}
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">Les coûts par km et par minute doivent refléter vos coûts réels vérifiés. Les prix de carburant externes ne sont pas simulés. Les changements de paramètres déclenchent une actualisation en arrière-plan.</p>
      </section>
      <section className="min-w-0 rounded-xl border bg-card p-5 shadow-soft">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="text-lg font-semibold text-foreground">Couverture géographique</h2><p className="text-xs text-muted-foreground">Zones de portée estimée et état de leur activation.</p></div>
          <span className="text-xs text-muted-foreground">{(data?.zones ?? []).filter((item: any) => item.geometry_geojson).length} zone(s) cartographiée(s)</span>
        </div>
        {data?.profile?.origin_lat != null && data?.profile?.origin_lng != null ? (
          <SmartDeliveryMap
            className="h-[300px] sm:h-[380px]"
            origin={{ lat: Number(data.profile.origin_lat), lng: Number(data.profile.origin_lng) }}
            zones={(data.zones ?? []).filter((item: any) => Boolean(item.geometry_geojson)).map((item: any) => ({ id: item.id, name: item.name, geometry_geojson: item.geometry_geojson, active: item.active }))}
            destinations={(data.quotes ?? []).filter((quote: any) => Number.isFinite(Number(quote.destination_lat)) && Number.isFinite(Number(quote.destination_lng))).slice(0, 20).map((quote: any) => ({ id: quote.id, latitude: Number(quote.destination_lat), longitude: Number(quote.destination_lng) }))}
          />
        ) : (
          <div className="grid min-h-48 place-items-center rounded-xl border border-dashed bg-muted/20 p-6 text-center">
            <p className="text-sm font-medium">Localisation de l'établissement en attente</p>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">La carte apparaîtra dès que l'adresse de l'établissement aura été géocodée.</p>
          </div>
        )}
      </section>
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
              <li key={z.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0 truncate">{z.name}</span><span className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">{(z as any).zone_kind === "isochrone" ? "Calculé à la commande" : formatMoney(Number(z.fee), tenant.currency)} · min {formatMoney(Number(z.min_order), tenant.currency)}<button onClick={async () => { await db.from("delivery_zones").delete().eq("id", z.id); refresh(); }} aria-label="Supprimer"><Trash2 className="h-4 w-4" /></button></span></li>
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
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 items-center gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full border bg-muted text-muted-foreground">{driverAvatarUrl(d.avatar_path) ? <img src={driverAvatarUrl(d.avatar_path)!} alt={"Photo de " + d.name} loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" /> : <UserRound className="h-5 w-5" />}</span><span className="min-w-0"><span className="block truncate font-medium">{d.name}</span><span className="block text-xs text-muted-foreground">{d.vehicle ?? ""}{d.phone ? " · " + d.phone : ""}</span></span></div>
                <span className="flex items-center gap-3 text-xs text-muted-foreground">{d.user_id ? "Appli connectée" : "Sans compte"}<label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium text-foreground hover:bg-muted/60" title="Téléverser une photo du coursier">{avatarBusy === d.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}<span className="hidden sm:inline">{d.avatar_path ? "Changer la photo" : "Ajouter une photo"}</span><input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={avatarBusy === d.id} onChange={(e) => { const file = e.currentTarget.files?.[0]; if (file) void uploadDriverAvatar(d, file); e.currentTarget.value = ""; }} /></label><button onClick={async () => { await db.from("drivers").delete().eq("id", d.id); refresh(); }} aria-label="Supprimer le coursier" title="Supprimer le coursier"><Trash2 className="h-4 w-4" /></button></span>
              </li>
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

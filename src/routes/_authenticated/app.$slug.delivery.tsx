import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Trash2, Camera, LoaderCircle, UserRound } from "lucide-react";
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

type DriverProfile = { id: string; name: string; phone?: string | null; vehicle?: string | null; user_id?: string | null; avatar_path?: string | null };

function Delivery() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const [zone, setZone] = useState({ name: "", fee: 500, min_order: 0 });
  const [drv, setDrv] = useState({ name: "", phone: "", vehicle: "Moto" });
  const [avatarBusy, setAvatarBusy] = useState<string | null>(null);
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
      return { zones: z.data ?? [], drivers: (d.data ?? []) as unknown as DriverProfile[] };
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

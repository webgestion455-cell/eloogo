import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { db, friendlyError } from "@/lib/db";
import { useTenant } from "@/modules/tenant-context";
import { PageHeader, Forbidden } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

export const Route = createFileRoute("/_authenticated/app/$slug/settings")({
  head: () => ({ meta: [{ title: "Paramètres — Vitrelo" }, { name: "description", content: "Paramètres de l'espace." }, { property: "og:title", content: "Paramètres — Vitrelo" }, { property: "og:description", content: "Paramètres." }] }),
  component: Settings,
});

const MODULES = [{ id: "restaurant", label: "Restaurant (menu, commandes, réservations)" }, { id: "delivery", label: "Livraison & suivi" }, { id: "marketing", label: "Promos & avis" }, { id: "sites", label: "Site public" }];

function Settings() {
  const { tenant, can } = useTenant();
  const qc = useQueryClient();
  const [f, setF] = useState({ ...tenant, settings: { ...tenant.settings } });
  if (!can("settings.manage")) return <Forbidden />;
  const s = f.settings as Record<string, unknown>;
  async function save() {
    const { error } = await db.from("tenants").update({ name: f.name, phone: f.phone, email: f.email, address: f.address, city: f.city, country: f.country, currency: f.currency, timezone: f.timezone, date_format: f.date_format, settings: f.settings, enabled_modules: f.enabled_modules }).eq("id", tenant.id);
    if (error) return toast.error(friendlyError(error));
    toast.success("Paramètres enregistrés"); qc.invalidateQueries({ queryKey: ["tenant", tenant.slug] });
  }
  const txt = (k: "name" | "phone" | "email" | "address" | "city" | "country" | "currency" | "timezone" | "date_format", label: string) => (
    <div className="space-y-1.5"><Label>{label}</Label><Input value={(f[k] as string) ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>
  );
  return (
    <>
      <PageHeader title="Paramètres" actions={<Button onClick={save}>Enregistrer</Button>} />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="grid gap-3 rounded-xl border bg-card p-5 shadow-soft sm:grid-cols-2">
          <h2 className="text-lg font-semibold sm:col-span-2">Entreprise</h2>
          {txt("name", "Nom")}{txt("phone", "Téléphone")}{txt("email", "Email")}{txt("address", "Adresse")}{txt("city", "Ville")}{txt("country", "Pays")}
        </section>
        <section className="grid gap-3 rounded-xl border bg-card p-5 shadow-soft sm:grid-cols-2">
          <h2 className="text-lg font-semibold sm:col-span-2">Région & activité</h2>
          {txt("currency", "Devise (code ISO)")}{txt("timezone", "Fuseau horaire")}{txt("date_format", "Format de date")}
          <div className="space-y-1.5"><Label>Capacité par créneau</Label><Input type="number" value={Number(s.capacity ?? 40)} onChange={(e) => setF({ ...f, settings: { ...s, capacity: Number(e.target.value) } })} /></div>
          <div className="space-y-1.5"><Label>Taux de fidélité (%)</Label><Input type="number" step="0.5" value={Number(s.loyalty_rate ?? 0.01) * 100} onChange={(e) => setF({ ...f, settings: { ...s, loyalty_rate: Number(e.target.value) / 100 } })} /></div>
          <label className="flex items-center gap-2 text-sm"><Switch checked={s.accepts_delivery !== false} onCheckedChange={(v) => setF({ ...f, settings: { ...s, accepts_delivery: v } })} />Livraison</label>
          <label className="flex items-center gap-2 text-sm"><Switch checked={s.accepts_takeaway !== false} onCheckedChange={(v) => setF({ ...f, settings: { ...s, accepts_takeaway: v } })} />À emporter</label>
        </section>
        <section className="space-y-3 rounded-xl border bg-card p-5 shadow-soft">
          <h2 className="text-lg font-semibold">Modules</h2>
          {MODULES.map((m) => (
            <label key={m.id} className="flex items-center justify-between text-sm">{m.label}<Switch checked={f.enabled_modules.includes(m.id)} onCheckedChange={(v) => setF({ ...f, enabled_modules: v ? [...f.enabled_modules, m.id] : f.enabled_modules.filter((x) => x !== m.id) })} /></label>
          ))}
        </section>
        <section className="space-y-2 rounded-xl border bg-card p-5 text-sm shadow-soft">
          <h2 className="text-lg font-semibold">Domaine</h2>
          <p>Adresse actuelle : <b>/s/{tenant.slug}</b></p>
          <p className="text-muted-foreground">La connexion d'un domaine personnalisé (plans Pro et Business) sera disponible dans une prochaine version.</p>
        </section>
      </div>
    </>
  );
}

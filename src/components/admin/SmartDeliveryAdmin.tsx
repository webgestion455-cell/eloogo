import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Activity, Globe2, RefreshCw, CheckCircle2, AlertTriangle, type LucideIcon } from "lucide-react";
import { db, friendlyError } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

type ProfileRow = {
  tenant_id: string; tenant_name: string; slug: string; sector: string; country: string | null; currency: string;
  status: string; provider_status: string; country_code: string | null; locality: string | null;
  zone_count: number; failed_jobs: number; last_error_code: string | null; updated_at: string;
};
type CountryPolicy = { country_code: string; enabled: boolean; max_distance_km: number | null; max_delivery_fee: number | null };
type Provider = { provider_key: string; enabled: boolean; status: string };

export function SmartDeliveryAdmin() {
  const qc = useQueryClient();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["admin-smart-delivery"],
    queryFn: async () => {
      const { data, error } = await (db as any).rpc("admin_get_smart_delivery_overview");
      if (error) throw error;
      return data as {
        profiles: ProfileRow[];
        countries: CountryPolicy[];
        providers: Provider[];
        summary: { total: number; ready: number; needs_configuration: number; degraded: number; failed: number };
      };
    },
    refetchInterval: 60_000,
  });
  const [countryCode, setCountryCode] = useState("BJ");
  const [countryEnabled, setCountryEnabled] = useState(true);
  const [maxDistance, setMaxDistance] = useState("");
  const [maxFee, setMaxFee] = useState("");
  const [saving, setSaving] = useState(false);
  const [providerBusy, setProviderBusy] = useState(false);

  async function saveCountryPolicy() {
    if (!/^[A-Z]{2}$/.test(countryCode)) return toast.error("Saisissez un code pays ISO à deux lettres.");
    if (maxDistance.trim() && (!Number.isFinite(Number(maxDistance)) || Number(maxDistance) <= 0)) return toast.error("Distance maximale invalide.");
    if (maxFee.trim() && (!Number.isFinite(Number(maxFee)) || Number(maxFee) < 0)) return toast.error("Plafond tarifaire invalide.");
    setSaving(true);
    try {
      const { error } = await (db as any).rpc("admin_update_delivery_country_policy", {
        p_country_code: countryCode,
        p_enabled: countryEnabled,
        p_max_distance_km: maxDistance.trim() ? Number(maxDistance) : null,
        p_max_delivery_fee: maxFee.trim() ? Number(maxFee) : null,
        p_settings: {},
      });
      if (error) throw error;
      toast.success("Politique pays enregistrée.");
      await qc.invalidateQueries({ queryKey: ["admin-smart-delivery"] });
    } catch (error) {
      toast.error(friendlyError(error));
    } finally {
      setSaving(false);
    }
  }

  async function toggleGraphHopper(enabled: boolean) {
    setProviderBusy(true);
    try {
      const { error } = await (db as any).rpc("admin_update_delivery_provider", {
        p_provider_key: "graphhopper",
        p_enabled: enabled,
        p_public_config: {},
      });
      if (error) throw error;
      toast.success(enabled ? "Fournisseur GraphHopper activé." : "Fournisseur GraphHopper désactivé.");
      await qc.invalidateQueries({ queryKey: ["admin-smart-delivery"] });
    } catch (error) {
      toast.error(friendlyError(error));
    } finally {
      setProviderBusy(false);
    }
  }

  const summary = data?.summary;
  const graphhopper = data?.providers?.find((provider) => provider.provider_key === "graphhopper");
  const statusLabels: Record<string, string> = {
    ready: "Opérationnel", queued: "En attente", initializing: "Initialisation", needs_configuration: "Configuration requise",
    degraded: "Dégradé", failed: "Échec", disabled: "Désactivé",
  };
  const statusLabel = (status: string) => statusLabels[status] ?? status;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-xl font-semibold sm:text-2xl">ElooGo Smart Delivery</h1><p className="mt-1 text-sm text-muted-foreground">Supervision des zones, fournisseurs et politiques nationales de livraison.</p></div>
        <Button variant="outline" size="sm" onClick={() => void refetch()}><RefreshCw className="mr-2 h-4 w-4" />Actualiser</Button>
      </header>

      {isError && <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">Impossible de charger les données Smart Delivery. Vérifiez les permissions et réessayez.</div>}
      <div className="grid gap-3 grid-cols-2 xl:grid-cols-5">
        {([
          { label: "Entreprises", value: summary?.total ?? 0, icon: Activity },
          { label: "Opérationnelles", value: summary?.ready ?? 0, icon: CheckCircle2 },
          { label: "À configurer", value: summary?.needs_configuration ?? 0, icon: AlertTriangle },
          { label: "Dégradées", value: summary?.degraded ?? 0, icon: AlertTriangle },
          { label: "En échec", value: summary?.failed ?? 0, icon: AlertTriangle },
        ] satisfies { label: string; value: number; icon: LucideIcon }[]).map(({ label, value, icon: Icon }) => (
          <div key={label} className="rounded-xl border bg-card p-4">
            <div className="flex items-center justify-between gap-2 text-muted-foreground"><span className="text-xs">{label}</span><Icon className="h-4 w-4" /></div>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{isLoading ? "—" : String(value)}</p>
          </div>
        ))}
      </div>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-semibold">Fournisseur de calcul routier</h2><p className="mt-1 text-xs text-muted-foreground">GraphHopper calcule les itinéraires et les isochrones. La clé API reste dans les secrets Cloudflare, jamais dans la base ou le navigateur.</p></div>
          <div className="flex items-center gap-2 text-sm"><span>{graphhopper?.enabled === false ? "Désactivé" : "Autorisé"}</span><Switch checked={graphhopper?.enabled !== false} disabled={providerBusy} onCheckedChange={(checked) => void toggleGraphHopper(checked)} /></div>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">État fournisseur : {graphhopper?.status ?? "non vérifié"}. La présence de la clé est vérifiée par le Worker au moment de l'initialisation.</p>
      </section>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <div className="mb-4 flex items-center gap-2"><Globe2 className="h-5 w-5 text-primary" /><div><h2 className="font-semibold">Politiques par pays</h2><p className="text-xs text-muted-foreground">Activer ou suspendre le service et définir des limites globales.</p></div></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1"><label className="text-xs font-medium">Code pays ISO</label><Input value={countryCode} maxLength={2} onChange={(e) => setCountryCode(e.target.value.toUpperCase())} /></div>
          <div className="space-y-1"><label className="text-xs font-medium">Distance maximale (km)</label><Input type="number" min="0.1" step="any" value={maxDistance} onChange={(e) => setMaxDistance(e.target.value)} placeholder="Sans limite" /></div>
          <div className="space-y-1"><label className="text-xs font-medium">Frais maximum (devise locale)</label><Input type="number" min="0" step="any" value={maxFee} onChange={(e) => setMaxFee(e.target.value)} placeholder="Sans plafond" /></div>
          <div className="flex items-end justify-between gap-3 rounded-lg border px-3 py-2"><span className="text-xs font-medium">Service autorisé</span><Switch checked={countryEnabled} onCheckedChange={setCountryEnabled} /></div>
        </div>
        <div className="mt-3"><Button onClick={() => void saveCountryPolicy()} disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer la politique"}</Button></div>
        <div className="mt-4 space-y-2">
          {(data?.countries ?? []).length === 0 ? <p className="text-xs text-muted-foreground">Aucune politique spécifique. Les pays restent soumis aux paramètres généraux.</p> :
            data!.countries.map((policy) => (
              <div key={policy.country_code} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs">
                <span className="font-semibold">{policy.country_code}</span><span>{policy.enabled ? "Activé" : "Désactivé"}</span>
                <span className="text-muted-foreground">{policy.max_distance_km == null ? "Distance libre" : `${policy.max_distance_km} km max`}</span>
                <span className="text-muted-foreground">{policy.max_delivery_fee == null ? "Tarif non plafonné" : `Plafond ${policy.max_delivery_fee}`}</span>
                <Button size="sm" variant="ghost" onClick={() => {
                  setCountryCode(policy.country_code); setCountryEnabled(policy.enabled);
                  setMaxDistance(policy.max_distance_km == null ? "" : String(policy.max_distance_km));
                  setMaxFee(policy.max_delivery_fee == null ? "" : String(policy.max_delivery_fee));
                }}>Modifier</Button>
              </div>
            ))}
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <h2 className="font-semibold">Entreprises et état du moteur</h2>
        <p className="mb-3 mt-1 text-xs text-muted-foreground">Données de diagnostic, sans coordonnées de clients ni informations de paiement.</p>
        <div className="space-y-2">
          {(data?.profiles ?? []).map((profile) => (
            <article key={profile.tenant_id} className="grid gap-2 rounded-lg border p-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
              <div className="min-w-0"><p className="truncate font-medium">{profile.tenant_name} <span className="font-normal text-muted-foreground">· {profile.slug}</span></p><p className="text-xs text-muted-foreground">{profile.sector} · {profile.country ?? "Pays non renseigné"} · {profile.currency}</p></div>
              <div className="text-xs"><span className="font-medium">{statusLabel(profile.status)}</span><p className="text-muted-foreground">{profile.zone_count} zone(s) · {profile.failed_jobs} échec(s)</p></div>
              <div className="text-xs text-muted-foreground sm:text-right">{profile.last_error_code ?? profile.provider_status ?? "—"}</div>
            </article>
          ))}
          {!isLoading && (data?.profiles ?? []).length === 0 && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Aucune entreprise éligible n'a encore initialisé Smart Delivery.</p>}
        </div>
      </section>
    </div>
  );
}

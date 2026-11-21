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
type CountryPolicy = { country_code: string; enabled: boolean; max_distance_km: number | null; max_delivery_fee: number | null; settings?: { isochrone_minutes?: number } };
type Provider = { provider_key: string; enabled: boolean; status: string };
type EconomicObservation = { country_code: string; metric: string; value: number; unit: string; currency: string | null; source_name: string; source_url: string | null; observed_at: string; fetched_at: string; freshness_seconds: number; confidence: number | null };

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
        economic_observations: EconomicObservation[];
        summary: { total: number; ready: number; needs_configuration: number; degraded: number; failed: number };
      };
    },
    refetchInterval: 60_000,
  });
  const [countryCode, setCountryCode] = useState("BJ");
  const [countryEnabled, setCountryEnabled] = useState(true);
  const [maxDistance, setMaxDistance] = useState("");
  const [maxFee, setMaxFee] = useState("");
  const [isochroneMinutes, setIsochroneMinutes] = useState("15");
  const [saving, setSaving] = useState(false);
  const [providerBusy, setProviderBusy] = useState(false);
  const [economicCountry, setEconomicCountry] = useState("BJ");
  const [economicMetric, setEconomicMetric] = useState("fuel_price_per_liter");
  const [economicValue, setEconomicValue] = useState("");
  const [economicCurrency, setEconomicCurrency] = useState("XOF");
  const [economicSource, setEconomicSource] = useState("");
  const [economicUrl, setEconomicUrl] = useState("");
  const [economicDate, setEconomicDate] = useState(new Date().toISOString().slice(0, 10));
  const [economicFreshnessDays, setEconomicFreshnessDays] = useState("7");
  const [economicConfidence, setEconomicConfidence] = useState("");
  const [economicBusy, setEconomicBusy] = useState(false);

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
        p_settings: { isochrone_minutes: Number(isochroneMinutes) },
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

  async function toggleFreeRouting(enabled: boolean) {
    setProviderBusy(true);
    try {
      const { error } = await (db as any).rpc("admin_update_delivery_provider", {
        p_provider_key: "open_source_estimate",
        p_enabled: enabled,
        p_public_config: {},
      });
      if (error) throw error;
      toast.success(enabled ? "Moteur libre activé." : "Moteur libre désactivé.");
      await qc.invalidateQueries({ queryKey: ["admin-smart-delivery"] });
    } catch (error) {
      toast.error(friendlyError(error));
    } finally {
      setProviderBusy(false);
    }
  }

  async function saveEconomicObservation() {
    if (!/^[A-Z]{2}$/.test(economicCountry) || !economicValue.trim() || !economicSource.trim() || !/^https:\/\//i.test(economicUrl)) {
      return toast.error("Renseignez le pays, la valeur, la source et une URL HTTPS vérifiable.");
    }
    const value = Number(economicValue);
    const freshnessDays = Number(economicFreshnessDays);
    if (!Number.isFinite(value) || value < 0 || !Number.isFinite(freshnessDays) || freshnessDays < 1
      || (economicConfidence.trim() && (!Number.isFinite(Number(economicConfidence)) || Number(economicConfidence) < 0 || Number(economicConfidence) > 1))) {
      return toast.error("Valeur économique ou durée de validité invalide.");
    }
    setEconomicBusy(true);
    try {
      const { error } = await (db as any).rpc("admin_upsert_delivery_economic_observation", {
        p_country_code: economicCountry,
        p_metric: economicMetric,
        p_value: value,
        p_unit: economicMetric.startsWith("fuel_price_per_liter") ? "currency/liter" : "%",
        p_currency: economicCurrency,
        p_source_name: economicSource,
        p_source_url: economicUrl,
        p_observed_at: new Date(economicDate + "T12:00:00.000Z").toISOString(),
        p_freshness_seconds: Math.round(freshnessDays * 86400),
        p_confidence: economicConfidence.trim() ? Number(economicConfidence) : null,
      });
      if (error) throw error;
      toast.success("Donnée économique enregistrée avec sa source et sa date.");
      setEconomicValue("");
      await qc.invalidateQueries({ queryKey: ["admin-smart-delivery"] });
    } catch (error) {
      toast.error(friendlyError(error));
    } finally {
      setEconomicBusy(false);
    }
  }

  const summary = data?.summary;
  const open_source_estimate = data?.providers?.find((provider) => provider.provider_key === "open_source_estimate");
  const statusLabels: Record<string, string> = {
    ready: "Opérationnel", queued: "En attente", initializing: "Initialisation", needs_configuration: "Configuration requise",
    degraded: "Dégradé", failed: "Échec", disabled: "Désactivé",
  };
  const statusLabel = (status: string) => statusLabels[status] ?? status;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-xl font-semibold sm:text-2xl">ElooGo Smart Delivery</h1><p className="mt-1 text-sm text-muted-foreground">Supervision des zones estimées, du moteur gratuit et des politiques nationales de livraison.</p></div>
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
          <div><h2 className="font-semibold">Moteur de calcul routier</h2><p className="mt-1 text-xs text-muted-foreground">Le moteur libre estime distances, durées et zones à partir des coordonnées. Aucun compte, aucune clé API et aucun abonnement.</p></div>
          <div className="flex items-center gap-2 text-sm"><span>{open_source_estimate?.enabled === false ? "Désactivé" : "Autorisé"}</span><Switch checked={open_source_estimate?.enabled !== false} disabled={providerBusy} onCheckedChange={(checked) => void toggleFreeRouting(checked)} /></div>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">État fournisseur : {open_source_estimate?.status ?? "non vérifié"}. Calcul local approximatif : les routes exactes et le trafic en temps réel ne sont pas fournis.</p>
      </section>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <div className="mb-4 flex items-center gap-2"><Globe2 className="h-5 w-5 text-primary" /><div><h2 className="font-semibold">Politiques par pays</h2><p className="text-xs text-muted-foreground">Activer ou suspendre le service et définir des limites de portée estimée.</p></div></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1"><label className="text-xs font-medium">Code pays ISO</label><Input value={countryCode} maxLength={2} onChange={(e) => setCountryCode(e.target.value.toUpperCase())} /></div>
          <div className="space-y-1"><label className="text-xs font-medium">Distance maximale (km)</label><Input type="number" min="0.1" step="any" value={maxDistance} onChange={(e) => setMaxDistance(e.target.value)} placeholder="Sans limite" /></div>
          <div className="space-y-1"><label className="text-xs font-medium">Frais maximum (devise locale)</label><Input type="number" min="0" step="any" value={maxFee} onChange={(e) => setMaxFee(e.target.value)} placeholder="Sans plafond" /></div>
          <div className="space-y-1"><label className="text-xs font-medium">Portée estimée max.</label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={isochroneMinutes} onChange={(e) => setIsochroneMinutes(e.target.value)}><option value="15">15 minutes</option><option value="20">20 minutes</option><option value="30">30 minutes</option></select></div>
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
                <span className="text-muted-foreground">{policy.settings?.isochrone_minutes ?? 15} min max</span>
                <Button size="sm" variant="ghost" onClick={() => {
                  setCountryCode(policy.country_code); setCountryEnabled(policy.enabled);
                  setMaxDistance(policy.max_distance_km == null ? "" : String(policy.max_distance_km));
                  setMaxFee(policy.max_delivery_fee == null ? "" : String(policy.max_delivery_fee));
                  setIsochroneMinutes(String(policy.settings?.isochrone_minutes ?? 15));
                }}>Modifier</Button>
              </div>
            ))}
        </div>
      </section>

      <section className="rounded-xl border bg-card p-4 sm:p-5">
        <h2 className="font-semibold">Données économiques vérifiées</h2>
        <p className="mb-4 mt-1 text-xs text-muted-foreground">Les données sont datées et sourcées. Une donnée carburant périmée n'est jamais utilisée pour calculer un tarif automatique.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1"><label className="text-xs font-medium">Pays ISO</label><Input maxLength={2} value={economicCountry} onChange={(e) => setEconomicCountry(e.target.value.toUpperCase())} /></div>
          <div className="space-y-1"><label className="text-xs font-medium">Indicateur</label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={economicMetric} onChange={(e) => setEconomicMetric(e.target.value)}><option value="fuel_price_per_liter">Essence / litre</option><option value="fuel_price_per_liter_diesel">Gasoil / litre</option><option value="inflation_rate">Inflation</option></select></div>
          <div className="space-y-1"><label className="text-xs font-medium">Valeur</label><Input type="number" min="0" step="any" value={economicValue} onChange={(e) => setEconomicValue(e.target.value)} /></div>
          <div className="space-y-1"><label className="text-xs font-medium">Devise</label><Input value={economicCurrency} onChange={(e) => setEconomicCurrency(e.target.value.toUpperCase())} maxLength={3} /></div>
          <div className="space-y-1"><label className="text-xs font-medium">Source / organisme</label><Input value={economicSource} onChange={(e) => setEconomicSource(e.target.value)} placeholder="Source officielle" /></div>
          <div className="space-y-1 sm:col-span-2"><label className="text-xs font-medium">URL HTTPS de la source</label><Input value={economicUrl} onChange={(e) => setEconomicUrl(e.target.value)} placeholder="https://…" /></div>
          <div className="space-y-1"><label className="text-xs font-medium">Date de constat</label><Input type="date" value={economicDate} onChange={(e) => setEconomicDate(e.target.value)} /></div>
          <div className="space-y-1"><label className="text-xs font-medium">Validité (jours)</label><Input type="number" min="1" value={economicFreshnessDays} onChange={(e) => setEconomicFreshnessDays(e.target.value)} /></div>
          <div className="space-y-1"><label className="text-xs font-medium">Confiance (0–1, facultatif)</label><Input type="number" min="0" max="1" step="0.01" value={economicConfidence} onChange={(e) => setEconomicConfidence(e.target.value)} placeholder="Non renseignée" /></div>
        </div>
        <div className="mt-3"><Button onClick={() => void saveEconomicObservation()} disabled={economicBusy}>{economicBusy ? "Enregistrement…" : "Enregistrer la donnée sourcée"}</Button></div>
        <div className="mt-4 space-y-2">
          {(data?.economic_observations ?? []).slice(0, 20).map((item) => {
            const stale = Date.now() - new Date(item.fetched_at).getTime() > item.freshness_seconds * 1000;
            return <div key={item.country_code + item.metric + item.fetched_at} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs">
              <span className="font-semibold">{item.country_code} · {item.metric}</span>
              <span>{item.value} {item.metric === "inflation_rate" ? "%" : `${item.currency ?? ""}${item.metric.startsWith("fuel_price_per_liter") ? "/L" : ""}`}</span>
              <span className="text-muted-foreground">{item.source_name} · {new Date(item.observed_at).toLocaleDateString()}</span>
              <span className={stale ? "text-amber-700" : "text-emerald-700"}>{stale ? "Périmée" : "Fraîche"}</span>
            </div>;
          })}
          {(data?.economic_observations ?? []).length === 0 && <p className="text-xs text-muted-foreground">Aucune observation économique enregistrée.</p>}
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

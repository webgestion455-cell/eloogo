import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { COUNTRIES } from "@/lib/countries";

type GeoFeature = { type?: string; geometry?: { type?: string; coordinates?: unknown }; properties?: Record<string, unknown> };
type Point = [number, number];

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function pointInRing(point: Point, ring: Point[]): boolean {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] ?? [0, 0];
    const [xj, yj] = ring[j] ?? [0, 0];
    const crosses = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / ((yj - yi) || Number.EPSILON) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

export function pointInsideGeoJson(point: Point, geometry: { type?: string; coordinates?: unknown }): boolean {
  const coords = geometry.coordinates;
  if (geometry.type === "Polygon" && Array.isArray(coords)) {
    const rings = coords as Point[][];
    return Boolean(rings[0] && pointInRing(point, rings[0]) && !rings.slice(1).some((ring) => pointInRing(point, ring)));
  }
  if (geometry.type === "MultiPolygon" && Array.isArray(coords)) {
    return (coords as Point[][][]).some((polygon) =>
      Boolean(polygon[0] && pointInRing(point, polygon[0]) && !polygon.slice(1).some((ring) => pointInRing(point, ring))),
    );
  }
  return false;
}

async function getFreshFuelObservation(db: any, countryCode: string | null, currency: string) {
  if (!countryCode) return null;
  const { data, error } = await db.from("delivery_economic_observations")
    .select("value,unit,currency,source_name,source_url,observed_at,fetched_at,freshness_seconds,confidence")
    .eq("country_code", countryCode).eq("metric", "fuel_price_per_liter")
    .order("observed_at", { ascending: false }).limit(1).maybeSingle();
  if (error || !data || data.unit !== "currency/liter"
    || String(data.currency ?? "").toUpperCase() !== currency.toUpperCase()) return null;
  const freshnessMs = Math.max(3600, Number(data.freshness_seconds ?? 86400)) * 1000;
  const now = Date.now();
  if (now - new Date(data.fetched_at).getTime() > freshnessMs
    || now - new Date(data.observed_at).getTime() > freshnessMs) return null;
  return data;
}

function hasUsablePricing(config: Record<string, unknown>, fuelAvailable = false): boolean {
  const base = Number(config.base_fee);
  const costPerKm = Number(config.cost_per_km);
  const costPerMinute = Number(config.cost_per_minute);
  const usesFuelSource = config.use_fuel_observation === true;
  const fuelInputsValid = config.fuel_consumption_l_per_100km !== null && config.fuel_consumption_l_per_100km !== undefined
    && Number(config.fuel_consumption_l_per_100km) > 0
    && Number.isFinite(Number(config.fuel_consumption_l_per_100km))
    && config.maintenance_cost_per_km !== null && config.maintenance_cost_per_km !== undefined
    && config.maintenance_cost_per_km !== "" && Number(config.maintenance_cost_per_km) >= 0
    && Number.isFinite(Number(config.maintenance_cost_per_km));
  const hasBaseFee = config.base_fee !== null && config.base_fee !== undefined && config.base_fee !== ""
    && isFiniteNumber(base) && base >= 0;
  const hasMinuteCost = config.cost_per_minute !== null && config.cost_per_minute !== undefined && config.cost_per_minute !== ""
    && isFiniteNumber(costPerMinute) && costPerMinute >= 0;
  const hasManualKmCost = config.cost_per_km !== null && config.cost_per_km !== undefined && config.cost_per_km !== ""
    && isFiniteNumber(costPerKm) && costPerKm >= 0;
  const kmCostValid = usesFuelSource ? fuelAvailable && fuelInputsValid : hasManualKmCost;
  return hasBaseFee && kmCostValid && hasMinuteCost;
}

export function calculateDeliveryPrice(
  config: Record<string, unknown>,
  distanceMeters: number,
  durationMilliseconds: number,
  subtotal: number,
  currency: string,
  countryMaximum?: number | null,
  fuelObservation?: { value: number; source_name: string; source_url: string | null; observed_at: string; currency: string } | null,
) {
  const usesFuelObservation = config.use_fuel_observation === true;
  if (usesFuelObservation && !fuelObservation) throw new Error("delivery_economic_data_stale");
  if (!hasUsablePricing(config, Boolean(fuelObservation)) || !isFiniteNumber(distanceMeters) || distanceMeters < 0
    || !isFiniteNumber(durationMilliseconds) || durationMilliseconds < 0
    || !isFiniteNumber(subtotal) || subtotal < 0) {
    throw new Error("delivery_pricing_not_configured");
  }
  const distanceKm = distanceMeters / 1000;
  const durationMinutes = durationMilliseconds / 60_000;
  const baseFee = Number(config.base_fee);
  if (usesFuelObservation && (!fuelObservation || fuelObservation.currency.toUpperCase() !== currency.toUpperCase())) {
    throw new Error("delivery_economic_data_stale");
  }
  const fuelConsumption = Number(config.fuel_consumption_l_per_100km ?? 0);
  const maintenanceCostPerKm = Number(config.maintenance_cost_per_km ?? 0);
  const fuelCostPerKm = usesFuelObservation ? Number(fuelObservation!.value) * fuelConsumption / 100 : 0;
  const effectiveCostPerKm = usesFuelObservation ? fuelCostPerKm + maintenanceCostPerKm : Number(config.cost_per_km);
  const distanceCost = distanceKm * effectiveCostPerKm;
  const timeCost = durationMinutes * Number(config.cost_per_minute);
  const operatingCost = distanceCost + timeCost;
  const rawMarginPercent = Number(config.margin_percent ?? 0);
  const rawAccessSurcharge = Number(config.access_surcharge ?? 0);
  const rawMinimum = Number(config.minimum_fee ?? 0);
  const rawConfiguredMaximum = config.maximum_fee == null || config.maximum_fee === "" ? Number.MAX_SAFE_INTEGER : Number(config.maximum_fee);
  if (![rawMarginPercent, rawAccessSurcharge, rawMinimum, rawConfiguredMaximum].every(Number.isFinite)
    || rawMarginPercent < 0 || rawAccessSurcharge < 0 || rawMinimum < 0 || rawConfiguredMaximum < 0
    || (countryMaximum != null && (!Number.isFinite(countryMaximum) || countryMaximum < 0))) {
    throw new Error("delivery_pricing_limits_invalid");
  }
  const marginPercent = Math.min(100, rawMarginPercent);
  const margin = (baseFee + operatingCost) * marginPercent / 100;
  const accessSurcharge = rawAccessSurcharge;
  const rawFee = baseFee + operatingCost + margin + accessSurcharge;
  const minimum = rawMinimum;
  const maximum = Math.min(rawConfiguredMaximum, countryMaximum == null ? Number.MAX_SAFE_INTEGER : countryMaximum);
  if (minimum > maximum) throw new Error("delivery_pricing_limits_invalid");
  const code = currency.toUpperCase();
  const decimals = ["XOF", "XAF", "JPY", "KRW"].includes(code) ? 0 : 2;
  const factor = 10 ** decimals;
  const rawFreeThreshold = Number(config.free_delivery_min_order ?? 0);
  if (!Number.isFinite(rawFreeThreshold) || rawFreeThreshold < 0) throw new Error("delivery_pricing_limits_invalid");
  const freeThreshold = rawFreeThreshold;
  const freeDelivery = freeThreshold > 0 && subtotal >= freeThreshold;
  const finalFee = freeDelivery ? 0 : Math.max(minimum, Math.min(maximum, Math.round(rawFee * factor) / factor));
  return {
    fee: finalFee,
    baseTransportCost: distanceCost,
    operatingCost,
    accessSurcharge,
    margin,
    breakdown: {
      base_fee: baseFee,
      distance_km: Number(distanceKm.toFixed(2)),
      route_distance_cost: Number(distanceCost.toFixed(decimals)),
      cost_per_km_used: Number(effectiveCostPerKm.toFixed(decimals)),
      fuel_price_per_liter: usesFuelObservation ? Number(Number(fuelObservation!.value).toFixed(decimals)) : null,
      fuel_consumption_l_per_100km: usesFuelObservation ? fuelConsumption : null,
      fuel_cost_per_km: usesFuelObservation ? Number(fuelCostPerKm.toFixed(decimals)) : null,
      maintenance_cost_per_km: usesFuelObservation ? Number(maintenanceCostPerKm.toFixed(decimals)) : null,
      fuel_source_name: usesFuelObservation ? fuelObservation!.source_name : null,
      fuel_source_url: usesFuelObservation ? fuelObservation!.source_url : null,
      fuel_observed_at: usesFuelObservation ? fuelObservation!.observed_at : null,
      duration_minutes: Number(durationMinutes.toFixed(1)),
      time_cost: Number(timeCost.toFixed(decimals)),
      operating_cost: Number(operatingCost.toFixed(decimals)),
      margin_percent: marginPercent,
      margin_amount: Number(margin.toFixed(decimals)),
      access_surcharge: accessSurcharge,
      uncapped_total: Number(rawFee.toFixed(decimals)),
      minimum_fee: minimum,
      maximum_fee: maximum === Number.MAX_SAFE_INTEGER ? null : maximum,
      free_delivery_threshold: freeThreshold || null,
      free_delivery_applied: freeDelivery,
      final_fee: finalFee,
    },
  };
}

async function geocodeTenant(address: string, city: string, country: string) {
  const query = [address, city, country].filter(Boolean).join(", ");
  const endpoint = new URL("https://photon.komoot.io/api/");
  endpoint.searchParams.set("q", query);
  endpoint.searchParams.set("limit", "1");
  endpoint.searchParams.set("lang", "en");
  const response = await fetch(endpoint, {
    headers: { Accept: "application/geo+json", "User-Agent": "ElooGo Smart Delivery (https://eloogo.app)" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("geocoding_provider_unavailable");
  const payload = await response.json() as { features?: GeoFeature[] };
  const feature = payload.features?.[0];
  const coordinates = feature?.geometry?.coordinates;
  if (!Array.isArray(coordinates) || !isFiniteNumber(coordinates[0]) || !isFiniteNumber(coordinates[1])) {
    throw new Error("geocoding_result_not_found");
  }
  return {
    lat: coordinates[1],
    lng: coordinates[0],
    properties: feature?.properties ?? {},
    query,
  };
}

async function fetchIsochrones(lat: number, lng: number, apiKey: string, vehicle: string): Promise<GeoFeature[]> {
  const endpoint = new URL("https://graphhopper.com/api/1/isochrone");
  endpoint.searchParams.set("point", `${lat},${lng}`);
  endpoint.searchParams.set("time_limit", "1800");
  endpoint.searchParams.set("buckets", "3");
  endpoint.searchParams.set("profile", vehicle);
  endpoint.searchParams.set("type", "geojson");
  endpoint.searchParams.set("key", apiKey);
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`routing_isochrone_${response.status}`);
  const payload = await response.json() as { features?: GeoFeature[] };
  const features = (payload.features ?? []).sort((a, b) =>
    Number(a.properties?.bucket ?? 0) - Number(b.properties?.bucket ?? 0));
  if (features.length !== 3 || features.some((feature) =>
    !feature.geometry || !["Polygon", "MultiPolygon"].includes(feature.geometry.type ?? ""))) {
    throw new Error("routing_isochrone_invalid_geometry");
  }
  return features;
}

async function initializeTenant(tenantId: string) {
  const { data: tenant, error: tenantError } = await supabaseAdmin.from("tenants")
    .select("id,name,sector,address,city,country,currency,status")
    .eq("id", tenantId).maybeSingle();
  if (tenantError) throw tenantError;
  if (!tenant || tenant.status !== "active" || !["restaurant", "commerce"].includes(tenant.sector)) return;

  const db = supabaseAdmin as any;
  const { data: profile, error: profileError } = await db.from("delivery_profiles")
    .select("*").eq("tenant_id", tenantId).maybeSingle();
  if (profileError) throw profileError;

  if (!tenant.address?.trim() || !tenant.country?.trim()) {
    await db.from("delivery_profiles").update({
      status: "needs_configuration",
      last_error_code: "business_address_incomplete",
      last_error_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("tenant_id", tenantId);
    return;
  }

  let origin = profile?.origin_lat != null && profile?.origin_lng != null
    ? { lat: Number(profile.origin_lat), lng: Number(profile.origin_lng), properties: {}, query: "stored_coordinates" }
    : null;
  if (!origin) origin = await geocodeTenant(tenant.address, tenant.city ?? "", tenant.country);

  const geocodeMetadata = {
    provider: "Photon / OpenStreetMap",
    query: origin.query,
    fetched_at: new Date().toISOString(),
    properties: origin.properties,
  };
  const countryCode = COUNTRIES.find((country) => country.name.toLocaleLowerCase() === String(tenant.country).toLocaleLowerCase())?.code
    ?? (/^[A-Z]{2}$/.test(String(tenant.country)) ? String(tenant.country).toUpperCase() : profile?.country_code ?? null);
  const { data: providerSettings } = await db.from("delivery_provider_settings")
    .select("enabled").eq("provider_key", "graphhopper").maybeSingle();
  const { data: countryPolicy } = countryCode
    ? await db.from("delivery_country_policies").select("enabled").eq("country_code", countryCode).maybeSingle()
    : { data: null };
  if (providerSettings?.enabled === false || countryPolicy?.enabled === false) {
    await db.from("delivery_profiles").update({
      status: "disabled", provider_key: "graphhopper",
      provider_status: providerSettings?.enabled === false ? "disabled" : "healthy",
      country_code: countryCode, origin_lat: origin.lat, origin_lng: origin.lng,
      locality: tenant.city, currency: tenant.currency,
      source_metadata: { geocoding: geocodeMetadata, disabled_by: providerSettings?.enabled === false ? "platform_provider_policy" : "country_policy" },
      last_geocoded_at: new Date().toISOString(),
      last_error_code: providerSettings?.enabled === false ? "routing_provider_disabled" : "delivery_country_disabled",
      last_error_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }).eq("tenant_id", tenantId);
    return;
  }
  const apiKey = process.env["GRAPHHOPPER_API_KEY"];

  const fuelObservation = await getFreshFuelObservation(db, countryCode, String(tenant.currency ?? profile?.currency ?? "XOF"));
  const pricingReady = hasUsablePricing((profile?.pricing_config ?? {}) as Record<string, unknown>, Boolean(fuelObservation));

  if (!apiKey) {
    await db.from("delivery_profiles").update({
      status: "needs_configuration",
      provider_key: "graphhopper",
      provider_status: "not_configured",
      origin_lat: origin.lat,
      origin_lng: origin.lng,
      country_code: countryCode,
      locality: tenant.city,
      currency: tenant.currency,
      source_metadata: { geocoding: geocodeMetadata, routing: { status: "missing_api_key" } },
      last_geocoded_at: new Date().toISOString(),
      last_error_code: "routing_provider_key_missing",
      last_error_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("tenant_id", tenantId);
    if (providerSettings) {
      await db.from("delivery_provider_settings").update({ status: "not_configured", updated_at: new Date().toISOString() })
        .eq("provider_key", "graphhopper");
    } else {
      await db.from("delivery_provider_settings").insert({
        provider_key: "graphhopper", enabled: true, status: "not_configured", public_config: {},
      });
    }
    return;
  }

  const vehicle = String(profile?.default_vehicle || "car");
  const generated = await fetchIsochrones(origin.lat, origin.lng, apiKey, vehicle);
  for (let index = 0; index < generated.length; index++) {
    const minutes = [10, 20, 30][index]!;
    const feature = generated[index]!;
    const zoneCode = `isochrone_${minutes}m`;
    const zonePayload = {
      tenant_id: tenantId,
      name: `Zone ${minutes} min`,
      zone_code: zoneCode,
      geometry_geojson: feature.geometry,
      center_lat: origin.lat,
      center_lng: origin.lng,
      route_duration_s: minutes * 60,
      confidence: null,
      pricing_breakdown: {},
      source_metadata: { provider: "GraphHopper", profile: vehicle, generated_at: new Date().toISOString(), time_limit_seconds: minutes * 60 },
      zone_kind: "isochrone",
      fee: 0,
      min_order: 0,
      active: pricingReady,
    };
    const { data: existing } = await db.from("delivery_zones").select("id")
      .eq("tenant_id", tenantId).eq("zone_code", zoneCode).maybeSingle();
    if (existing?.id) {
      const { error } = await db.from("delivery_zones").update(zonePayload).eq("id", existing.id).eq("tenant_id", tenantId);
      if (error) throw error;
    } else {
      const { error } = await db.from("delivery_zones").insert(zonePayload);
      if (error) throw error;
    }
  }

  const ready = pricingReady;
  if (providerSettings) {
    await db.from("delivery_provider_settings").update({ status: "healthy", updated_at: new Date().toISOString() })
      .eq("provider_key", "graphhopper");
  } else {
    await db.from("delivery_provider_settings").insert({
      provider_key: "graphhopper", enabled: true, status: "healthy", public_config: {},
    });
  }
  await db.from("delivery_profiles").update({
    status: ready ? "ready" : "needs_configuration",
    provider_key: "graphhopper",
    provider_status: "healthy",
    origin_lat: origin.lat,
    origin_lng: origin.lng,
    locality: tenant.city,
    currency: tenant.currency,
    source_metadata: {
      geocoding: geocodeMetadata,
      routing: { provider: "GraphHopper", profile: vehicle, isochrones: [600, 1200, 1800], fetched_at: new Date().toISOString() },
    },
    last_geocoded_at: new Date().toISOString(),
    last_zone_refresh_at: new Date().toISOString(),
    next_refresh_at: new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString(),
    last_error_code: ready ? null : "pricing_parameters_missing",
    last_error_at: ready ? null : new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).eq("tenant_id", tenantId);
}

async function processJob(job: { id: string; tenant_id: string; job_type: string; attempts: number; lock_token: string }) {
  const db = supabaseAdmin as any;
  try {
    if (job.job_type === "initialize" || job.job_type === "refresh_zones") {
      await initializeTenant(job.tenant_id);
    } else if (job.job_type === "refresh_pricing") {
      const { data: profile, error } = await db.from("delivery_profiles")
        .select("pricing_config,provider_status,country_code,currency").eq("tenant_id", job.tenant_id).maybeSingle();
      if (error) throw error;
      const { count: zoneCount, error: zoneCountError } = await db.from("delivery_zones")
        .select("id", { count: "exact", head: true }).eq("tenant_id", job.tenant_id)
        .eq("zone_kind", "isochrone").not("geometry_geojson", "is", null);
      if (zoneCountError) throw zoneCountError;
      const fuelObservation = await getFreshFuelObservation(db, profile?.country_code ?? null, String(profile?.currency ?? "XOF"));
      const active = hasUsablePricing((profile?.pricing_config ?? {}) as Record<string, unknown>, Boolean(fuelObservation))
        && profile?.provider_status === "healthy" && Number(zoneCount ?? 0) > 0;
      await db.from("delivery_zones").update({ active }).eq("tenant_id", job.tenant_id).eq("zone_kind", "isochrone");
      await db.from("delivery_profiles").update({
        status: active ? "ready" : "needs_configuration",
        last_pricing_refresh_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        last_error_code: active ? null : "pricing_parameters_missing",
      }).eq("tenant_id", job.tenant_id);
    }
    await db.from("delivery_engine_jobs").update({
      status: "completed", locked_at: null, lock_token: null, updated_at: new Date().toISOString(),
    }).eq("id", job.id).eq("lock_token", job.lock_token);
  } catch (error) {
    const attempts = Number(job.attempts ?? 1);
    const retry = attempts < 6;
    const message = error instanceof Error ? error.message : "delivery_engine_failed";
    const delayMinutes = Math.min(360, 2 ** attempts * 2);
    await db.from("delivery_engine_jobs").update({
      status: retry ? "retry" : "failed",
      run_after: new Date(Date.now() + delayMinutes * 60_000).toISOString(),
      locked_at: null,
      lock_token: null,
      last_error_code: message.slice(0, 120),
      updated_at: new Date().toISOString(),
    }).eq("id", job.id).eq("lock_token", job.lock_token);
    if (message.startsWith("routing_")) {
      await db.from("delivery_provider_settings").update({ status: "degraded", updated_at: new Date().toISOString() })
        .eq("provider_key", "graphhopper");
    }
    await db.from("delivery_profiles").update({
      status: retry ? "degraded" : "failed",
      last_error_code: message.slice(0, 120),
      last_error_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("tenant_id", job.tenant_id);
    console.error("[smart-delivery] job failed", { jobId: job.id, tenantId: job.tenant_id, error: message });
  }
}

export async function runSmartDeliveryMaintenance() {
  const db = supabaseAdmin as any;
  const now = new Date().toISOString();
  const { data: dueProfiles } = await db.from("delivery_profiles").select("tenant_id")
    .eq("status", "ready").eq("management_mode", "automatic").lte("next_refresh_at", now).limit(100);
  if (dueProfiles?.length) {
    for (const profile of dueProfiles as Array<{ tenant_id: string }>) {
      const { error: queueError } = await db.from("delivery_engine_jobs").insert({
        tenant_id: profile.tenant_id,
        job_type: "refresh_zones",
        payload: { reason: "scheduled_weekly_refresh" },
      });
      if (queueError && queueError.code !== "23505") {
        console.error("[smart-delivery] unable to queue weekly refresh", { tenantId: profile.tenant_id, code: queueError.code });
      }
    }
  }
  const { data: staleRoutes } = await db.from("delivery_route_cache").select("id").lt("expires_at", now).limit(500);
  if (staleRoutes?.length) {
    await db.from("delivery_route_cache").delete().in("id", staleRoutes.map((row: { id: string }) => row.id));
  }
  const quoteCutoff = new Date(Date.now() - 7 * 24 * 60 * 60_000).toISOString();
  const { data: staleQuotes } = await db.from("delivery_quotes").select("id")
    .lt("expires_at", quoteCutoff).is("order_id", null).limit(500);
  if (staleQuotes?.length) {
    await db.from("delivery_quotes").delete().in("id", staleQuotes.map((row: { id: string }) => row.id));
  }
  const { data: jobs, error } = await db.rpc("claim_smart_delivery_jobs", { p_limit: 8 });
  if (error) throw error;
  for (const job of jobs ?? []) await processJob(job);
  return { processed: (jobs ?? []).length, routeCachePurged: staleRoutes?.length ?? 0, quotesPurged: staleQuotes?.length ?? 0 };
}

export async function quoteSmartDelivery(input: {
  slug: string;
  latitude?: number | null;
  longitude?: number | null;
  address?: string;
  subtotal: number;
}) {
  const db = supabaseAdmin as any;
  const { data: tenant, error: tenantError } = await db.from("tenants")
    .select("id,sector,currency,status,city,country").eq("slug", input.slug.toLowerCase()).maybeSingle();
  if (tenantError) throw tenantError;
  if (!tenant || tenant.status !== "active" || !["restaurant", "commerce"].includes(tenant.sector)) {
    throw new Error("delivery_business_unavailable");
  }
  const { data: profile, error: profileError } = await db.from("delivery_profiles")
    .select("*").eq("tenant_id", tenant.id).maybeSingle();
  if (profileError) throw profileError;
  if (!profile || profile.status !== "ready" || profile.provider_status !== "healthy") {
    throw new Error("smart_delivery_not_ready");
  }
  const apiKey = process.env["GRAPHHOPPER_API_KEY"];
  if (!apiKey) throw new Error("routing_provider_not_configured");
  const { data: providerSettings } = await db.from("delivery_provider_settings")
    .select("enabled").eq("provider_key", "graphhopper").maybeSingle();
  if (providerSettings?.enabled === false) throw new Error("routing_provider_disabled");
  const { data: countryPolicy } = profile.country_code
    ? await db.from("delivery_country_policies").select("enabled,max_distance_km,max_delivery_fee")
        .eq("country_code", profile.country_code).maybeSingle()
    : { data: null };
  if (countryPolicy?.enabled === false) throw new Error("delivery_country_disabled");

  let destinationLat = input.latitude ?? null;
  let destinationLng = input.longitude ?? null;
  let geocodeMetadata: Record<string, unknown> | null = null;
  if (destinationLat == null || destinationLng == null) {
    if (!input.address?.trim()) throw new Error("delivery_destination_required");
    const destination = await geocodeTenant(input.address, tenant.city ?? "", tenant.country ?? "");
    destinationLat = destination.lat;
    destinationLng = destination.lng;
    geocodeMetadata = { provider: "Photon / OpenStreetMap", query: destination.query, fetched_at: new Date().toISOString() };
  }
  if (!isFiniteNumber(destinationLat) || !isFiniteNumber(destinationLng)) throw new Error("delivery_destination_invalid");

  const vehicle = String(profile.default_vehicle || "car");
  const routeKey = [
    Number(profile.origin_lat).toFixed(5), Number(profile.origin_lng).toFixed(5),
    destinationLat.toFixed(5), destinationLng.toFixed(5), vehicle,
  ].join(":");
  const now = new Date();
  const { data: cachedRoute } = await db.from("delivery_route_cache").select("route_distance_m,route_duration_ms,route_geometry")
    .eq("tenant_id", tenant.id).eq("route_key", routeKey).gt("expires_at", now.toISOString()).maybeSingle();
  let route: { distance: number; time: number; points?: { type?: string; coordinates?: unknown } };
  if (cachedRoute) {
    route = {
      distance: Number(cachedRoute.route_distance_m),
      time: Number(cachedRoute.route_duration_ms),
      points: cachedRoute.route_geometry ?? undefined,
    };
  } else {
    const routeUrl = new URL("https://graphhopper.com/api/1/route");
    routeUrl.searchParams.set("point", `${profile.origin_lat},${profile.origin_lng}`);
    routeUrl.searchParams.append("point", `${destinationLat},${destinationLng}`);
    routeUrl.searchParams.set("profile", vehicle);
    routeUrl.searchParams.set("points_encoded", "false");
    routeUrl.searchParams.set("key", apiKey);
    const routeResponse = await fetch(routeUrl, { signal: AbortSignal.timeout(10000) });
    if (!routeResponse.ok) throw new Error("routing_provider_unavailable");
    const routePayload = await routeResponse.json() as { paths?: Array<{ distance?: number; time?: number; points?: { type?: string; coordinates?: unknown } }> };
    const routeResult = routePayload.paths?.[0];
    if (!routeResult || !isFiniteNumber(routeResult.distance) || !isFiniteNumber(routeResult.time)) throw new Error("routing_result_unavailable");
    route = { distance: routeResult.distance, time: routeResult.time, points: routeResult.points };
    const fetchedAt = new Date().toISOString();
    await db.from("delivery_route_cache").upsert({
      tenant_id: tenant.id,
      route_key: routeKey,
      destination_lat: destinationLat,
      destination_lng: destinationLng,
      vehicle,
      route_distance_m: Math.round(route.distance),
      route_duration_ms: Math.round(route.time),
      route_geometry: route.points ?? null,
      provider_key: "graphhopper",
      source_metadata: { fetched_at: fetchedAt },
      fetched_at: fetchedAt,
      expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
    }, { onConflict: "tenant_id,route_key" });
  }

  const { data: zones, error: zonesError } = await db.from("delivery_zones")
    .select("id,name,fee,min_order,geometry_geojson,active,route_duration_s").eq("tenant_id", tenant.id).eq("active", true)
    .order("route_duration_s", { ascending: true });
  if (zonesError) throw zonesError;
  const zone = (zones ?? []).find((candidate: any) => candidate.geometry_geojson
    && pointInsideGeoJson([destinationLng!, destinationLat!], candidate.geometry_geojson));
  if (!zone) throw new Error("delivery_destination_outside_zone");
  if (input.subtotal < Number(zone.min_order ?? 0)) throw new Error("delivery_minimum_order_not_met");

  const config = (profile.pricing_config ?? {}) as Record<string, unknown>;
  if (!hasUsablePricing(config)) throw new Error("delivery_pricing_not_configured");
  const distanceKm = route.distance / 1000;
  const durationMinutes = route.time / 60_000;
  if (countryPolicy?.max_distance_km != null && distanceKm > Number(countryPolicy.max_distance_km)) throw new Error("delivery_country_distance_limit_exceeded");
  const currency = String(tenant.currency ?? profile.currency ?? "XOF").toUpperCase();
  const fuelObservation = config.use_fuel_observation === true
    ? await getFreshFuelObservation(db, profile.country_code ?? null, currency)
    : null;
  const priced = calculateDeliveryPrice(config, route.distance, route.time, input.subtotal, currency,
    countryPolicy?.max_delivery_fee == null ? null : Number(countryPolicy.max_delivery_fee), fuelObservation);
  const finalFee = priced.fee;
  const breakdown = priced.breakdown;
  const { data: quote, error: quoteError } = await db.from("delivery_quotes").insert({
    tenant_id: tenant.id,
    zone_id: zone.id,
    origin_lat: profile.origin_lat,
    origin_lng: profile.origin_lng,
    destination_lat: destinationLat,
    destination_lng: destinationLng,
    route_distance_m: Math.round(route.distance),
    route_duration_s: Math.round(route.time / 1000),
    vehicle,
    currency,
    base_transport_cost: priced.baseTransportCost,
    operating_cost: priced.operatingCost,
    access_surcharge: priced.accessSurcharge,
    commercial_margin: priced.margin,
    final_fee: finalFee,
    order_subtotal: input.subtotal,
    breakdown,
    provider_key: "graphhopper",
    confidence: null,
    source_metadata: { routing_provider: cachedRoute ? "GraphHopper (cache)" : "GraphHopper", fetched_at: new Date().toISOString(), route_geometry: route.points ?? null, destination_geocoding: geocodeMetadata },
  }).select("id,expires_at").single();
  if (quoteError) throw quoteError;
  return {
    quoteId: quote.id,
    expiresAt: quote.expires_at,
    zone: zone.name,
    distanceMeters: Math.round(route.distance),
    durationSeconds: Math.round(route.time / 1000),
    fee: finalFee,
    currency,
    breakdown,
    provider: "GraphHopper",
    destination: { latitude: destinationLat, longitude: destinationLng },
  };
}

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { COUNTRIES } from "@/lib/countries";
import { calculateDeliveryPrice, hasUsablePricing, isFiniteNumber } from "@/lib/server/smart-delivery-pricing";
import { pointInsideGeoJson } from "@/lib/server/smart-delivery-geo";
import { getRoutingProvider } from "@/lib/server/smart-delivery-routing";
import { getGeocodingProvider } from "@/lib/server/smart-delivery-geocoding";

async function getFreshFuelObservation(db: any, countryCode: string | null, currency: string, fuelType: unknown = "gasoline") {
  if (!countryCode) return null;
  const metric = String(fuelType).toLowerCase() === "diesel" ? "fuel_price_per_liter_diesel" : "fuel_price_per_liter";
  const { data, error } = await db.from("delivery_economic_observations")
    .select("value,unit,currency,source_name,source_url,observed_at,fetched_at,freshness_seconds,confidence")
    .eq("country_code", countryCode).eq("metric", metric)
    .order("observed_at", { ascending: false }).limit(1).maybeSingle();
  if (error || !data || data.unit !== "currency/liter"
    || String(data.currency ?? "").toUpperCase() !== currency.toUpperCase()) return null;
  const freshnessMs = Math.max(3600, Number(data.freshness_seconds ?? 86400)) * 1000;
  const now = Date.now();
  if (now - new Date(data.fetched_at).getTime() > freshnessMs
    || now - new Date(data.observed_at).getTime() > freshnessMs) return null;
  return data;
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

  const geocodingProvider = getGeocodingProvider("photon");
  let origin = profile?.origin_lat != null && profile?.origin_lng != null
    ? { lat: Number(profile.origin_lat), lng: Number(profile.origin_lng), properties: {}, query: "stored_coordinates" }
    : null;
  if (!origin) origin = await geocodingProvider.geocode(tenant.address, tenant.city ?? "", tenant.country);

  const geocodeMetadata = {
    provider: geocodingProvider.key,
    query: origin.query,
    fetched_at: new Date().toISOString(),
    properties: origin.properties,
  };
  const normalizeCountry = (value: unknown) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase().trim();
  const countryCode = COUNTRIES.find((country) => normalizeCountry(country.name) === normalizeCountry(tenant.country))?.code
    ?? (/^[A-Z]{2}$/.test(String(tenant.country)) ? String(tenant.country).toUpperCase() : profile?.country_code ?? null);
  const providerKey = process.env.GOOGLE_MAPS_API_KEY ? "google_maps" : String(profile?.provider_key || "open_source_estimate");
  const routingProvider = getRoutingProvider(providerKey);
  const { data: providerSettings } = await db.from("delivery_provider_settings")
    .select("enabled").eq("provider_key", providerKey).maybeSingle();
  const { data: countryPolicy } = countryCode
    ? await db.from("delivery_country_policies").select("enabled,settings").eq("country_code", countryCode).maybeSingle()
    : { data: null };
  if (providerSettings?.enabled === false || countryPolicy?.enabled === false) {
    await db.from("delivery_profiles").update({
      status: "disabled", provider_key: providerKey,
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

  const fuelObservation = await getFreshFuelObservation(db, countryCode, String(tenant.currency ?? profile?.currency ?? "XOF"), (profile?.pricing_config as Record<string, unknown> | undefined)?.fuel_type);
  const pricingReady = hasUsablePricing((profile?.pricing_config ?? {}) as Record<string, unknown>, Boolean(fuelObservation));

  const vehicle = String(profile?.default_vehicle || "car");
  const requestedMinutes = Number(countryPolicy?.settings?.isochrone_minutes ?? 15);
  const isochroneMinutes = [15, 20, 30].includes(requestedMinutes) ? requestedMinutes : 15;
  const generated = await routingProvider.fetchIsochrones(origin.lat, origin.lng, vehicle, isochroneMinutes);
  for (let index = 0; index < generated.length; index++) {
    const minutes = [Math.ceil(isochroneMinutes / 3), Math.ceil(isochroneMinutes * 2 / 3), isochroneMinutes][index]!;
    const feature = generated[index]!;
    const zoneCode = `isochrone_${minutes}m`;
    const zonePayload = {
      tenant_id: tenantId,
      name: `Zone estimée ${minutes} min`,
      zone_code: zoneCode,
      geometry_geojson: feature.geometry,
      center_lat: origin.lat,
      center_lng: origin.lng,
      route_duration_s: minutes * 60,
      confidence: null,
      pricing_breakdown: {},
      source_metadata: { provider: providerKey, profile: vehicle, generated_at: new Date().toISOString(), time_limit_seconds: minutes * 60 },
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
      .eq("provider_key", providerKey);
  } else {
    await db.from("delivery_provider_settings").insert({
      provider_key: providerKey, enabled: true, status: "healthy", public_config: {},
    });
  }
  await db.from("delivery_profiles").update({
    status: ready ? "ready" : "needs_configuration",
    provider_key: providerKey,
    provider_status: "healthy",
    origin_lat: origin.lat,
    origin_lng: origin.lng,
    locality: tenant.city,
    currency: tenant.currency,
    source_metadata: {
      geocoding: geocodeMetadata,
      routing: { provider: routingProvider.key, profile: vehicle, model: providerKey === "google_maps" ? "google_routes_traffic_aware" : "geodesic_speed_estimate", isochrones: [Math.ceil(isochroneMinutes / 3) * 60, Math.ceil(isochroneMinutes * 2 / 3) * 60, isochroneMinutes * 60], fetched_at: new Date().toISOString() },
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
      const fuelObservation = await getFreshFuelObservation(db, profile?.country_code ?? null, String(profile?.currency ?? "XOF"), (profile?.pricing_config as Record<string, unknown> | undefined)?.fuel_type);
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
  const { error: freshnessError } = await db.rpc("reconcile_smart_delivery_economic_freshness");
  if (freshnessError) console.error("[smart-delivery] economic freshness reconciliation failed", freshnessError.code);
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
  const quoteCutoff = new Date(Date.now() - 7 * 24 * 60 * 60_000).toISOString();
  const { data: staleQuotes } = await db.from("delivery_quotes").select("id")
    .lt("expires_at", quoteCutoff).is("order_id", null).limit(500);
  if (staleQuotes?.length) {
    await db.from("delivery_quotes").delete().in("id", staleQuotes.map((row: { id: string }) => row.id));
  }
  const { data: jobs, error } = await db.rpc("claim_smart_delivery_jobs", { p_limit: 8 });
  if (error) throw error;
  for (const job of jobs ?? []) await processJob(job);
  return { processed: (jobs ?? []).length, quotesPurged: staleQuotes?.length ?? 0 };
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
  const routingProvider = getRoutingProvider(process.env.GOOGLE_MAPS_API_KEY ? "google_maps" : String(profile.provider_key || "open_source_estimate"));
  const { data: providerSettings } = await db.from("delivery_provider_settings")
    .select("enabled").eq("provider_key", routingProvider.key).maybeSingle();
  if (providerSettings?.enabled === false) throw new Error("routing_provider_disabled");
  const { data: countryPolicy } = profile.country_code
    ? await db.from("delivery_country_policies").select("enabled,max_distance_km,max_delivery_fee")
        .eq("country_code", profile.country_code).maybeSingle()
    : { data: null };
  if (countryPolicy?.enabled === false) throw new Error("delivery_country_disabled");

  const geocodingProvider = getGeocodingProvider("photon");
  let destinationLat = input.latitude ?? null;
  let destinationLng = input.longitude ?? null;
  let geocodeMetadata: Record<string, unknown> | null = null;
  if (destinationLat == null || destinationLng == null) {
    if (!input.address?.trim()) throw new Error("delivery_destination_required");
    const destination = await geocodingProvider.geocode(input.address, tenant.city ?? "", tenant.country ?? "");
    destinationLat = destination.lat;
    destinationLng = destination.lng;
    geocodeMetadata = { provider: geocodingProvider.key, query: destination.query, fetched_at: new Date().toISOString() };
  }
  if (!isFiniteNumber(destinationLat) || !isFiniteNumber(destinationLng)) throw new Error("delivery_destination_invalid");

  const vehicle = String(profile.default_vehicle || "car");
  const route = await routingProvider.fetchRoute(
    { lat: Number(profile.origin_lat), lng: Number(profile.origin_lng) },
    { lat: destinationLat, lng: destinationLng },
    vehicle,
  );
  if (!isFiniteNumber(route.distance) || route.distance < 0 || !isFiniteNumber(route.time) || route.time < 0) {
    throw new Error("delivery_route_estimate_invalid");
  }
  const distanceKm = route.distance / 1000;
  if (countryPolicy?.max_distance_km != null && distanceKm > Number(countryPolicy.max_distance_km)) {
    throw new Error("delivery_country_distance_limit_exceeded");
  }
  if (!isFiniteNumber(input.subtotal) || input.subtotal < 0) throw new Error("delivery_order_subtotal_invalid");

  const { data: zones, error: zonesError } = await db.from("delivery_zones")
    .select("id,name,min_order,route_duration_s,geometry_geojson")
    .eq("tenant_id", tenant.id)
    .eq("zone_kind", "isochrone")
    .eq("active", true)
    .not("geometry_geojson", "is", null)
    .order("route_duration_s", { ascending: true });
  if (zonesError) throw zonesError;
  const zone = routingProvider.key === "google_maps"
    ? (zones ?? [])[0]
    : (zones ?? []).find((candidate: { geometry_geojson: { type?: string; coordinates?: unknown } | null }) =>
        candidate.geometry_geojson && pointInsideGeoJson([destinationLng!, destinationLat!], candidate.geometry_geojson),
      );
  if (!zone) throw new Error("delivery_destination_outside_zone");
  if (Number(zone.min_order ?? 0) > input.subtotal) throw new Error("delivery_minimum_order_not_met");

  const config = (profile.pricing_config ?? {}) as Record<string, unknown>;
  const currency = String(tenant.currency ?? profile.currency ?? "XOF").trim().toUpperCase();
  const fuelObservation = config.use_fuel_observation === true
    ? await getFreshFuelObservation(db, profile.country_code ?? null, currency, config.fuel_type)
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
    provider_key: routingProvider.key,
    confidence: null,
    source_metadata: { routing_provider: routingProvider.key, fetched_at: new Date().toISOString(), destination_geocoding: geocodeMetadata },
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
    provider: routingProvider.key,
    destination: { latitude: destinationLat, longitude: destinationLng },
  };
}

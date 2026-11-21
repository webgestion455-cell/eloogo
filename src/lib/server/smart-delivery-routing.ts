import type { GeoFeature } from "@/lib/server/smart-delivery-geo";

export type RoadRoute = { distance: number; time: number };

export interface RoutingProvider {
  key: string;
  fetchIsochrones(lat: number, lng: number, vehicle: string, maxMinutes: number): Promise<GeoFeature[]>;
  fetchRoute(origin: { lat: number; lng: number }, destination: { lat: number; lng: number }, vehicle: string): Promise<RoadRoute>;
}

const EARTH_RADIUS_M = 6_371_000;
const ROAD_DETOUR_FACTOR = 1.35;
const SPEED_KMH: Record<string, number> = { car: 25, scooter: 22, bike: 14, bicycle: 14, small_truck: 20, foot: 4.8 };

function averageSpeed(vehicle: string) {
  return SPEED_KMH[vehicle] ?? SPEED_KMH.car!;
}

function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = (value: number) => value * Math.PI / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(Math.min(1, x)));
}

function circlePolygon(lat: number, lng: number, radiusMeters: number): GeoFeature["geometry"] {
  const points: number[][] = [];
  const latRad = lat * Math.PI / 180;
  for (let i = 0; i <= 48; i++) {
    const bearing = 2 * Math.PI * i / 48;
    const angular = radiusMeters / EARTH_RADIUS_M;
    const targetLat = Math.asin(Math.sin(latRad) * Math.cos(angular)
      + Math.cos(latRad) * Math.sin(angular) * Math.cos(bearing));
    const targetLng = lng * Math.PI / 180 + Math.atan2(
      Math.sin(bearing) * Math.sin(angular) * Math.cos(latRad),
      Math.cos(angular) - Math.sin(latRad) * Math.sin(targetLat),
    );
    points.push([targetLng * 180 / Math.PI, targetLat * 180 / Math.PI]);
  }
  return { type: "Polygon", coordinates: [points] };
}

/**
 * Keyless fallback estimate. It is explicitly an approximation, not a road route.
 */
const openSourceEstimateProvider: RoutingProvider = {
  key: "open_source_estimate",
  async fetchIsochrones(lat, lng, vehicle, maxMinutes) {
    const speed = averageSpeed(vehicle);
    return [1, 2, 3].map((bucket) => {
      const minutes = maxMinutes * bucket / 3;
      const radius = speed * 1000 * (minutes / 60) / ROAD_DETOUR_FACTOR;
      return {
        type: "Feature",
        geometry: circlePolygon(lat, lng, radius),
        properties: { bucket, minutes, estimate: true, method: "geodesic_speed_model" },
      } as GeoFeature;
    });
  },
  async fetchRoute(origin, destination, vehicle) {
    const straightLine = distanceMeters(origin, destination);
    const distance = straightLine * ROAD_DETOUR_FACTOR;
    const speedMetersPerSecond = averageSpeed(vehicle) * 1000 / 3600;
    return { distance, time: distance / speedMetersPerSecond * 1000 };
  },
};

function parseGoogleDuration(value: unknown): number {
  if (typeof value !== "string" || !/^\d+(\.\d+)?s$/.test(value)) {
    throw new Error("google_routes_invalid_duration");
  }
  const seconds = Number(value.slice(0, -1));
  if (!Number.isFinite(seconds) || seconds < 0) throw new Error("google_routes_invalid_duration");
  return seconds * 1000;
}

/**
 * Google Routes API: real road distance and ETA. Traffic-aware routing is requested
 * for motor vehicles. No straight-line fallback is used when Google is configured:
 * a provider outage must never silently produce a misleading customer price.
 */
const googleMapsProvider: RoutingProvider = {
  key: "google_maps",
  async fetchIsochrones(lat, lng, vehicle, maxMinutes) {
    // Routes API does not expose true isochrones. Keep the legacy estimate solely
    // for the existing service-area UI; quote eligibility is determined by the
    // actual Google road route, not by these approximate circles.
    return openSourceEstimateProvider.fetchIsochrones(lat, lng, vehicle, maxMinutes);
  },
  async fetchRoute(origin, destination, vehicle) {
    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    if (!apiKey) throw new Error("google_maps_api_key_missing");

    const travelMode = vehicle === "foot" ? "WALK"
      : vehicle === "bike" || vehicle === "bicycle" ? "BICYCLE"
      : vehicle === "scooter" ? "TWO_WHEELER" : "DRIVE";
    const trafficAware = travelMode === "DRIVE" || travelMode === "TWO_WHEELER";
    const response = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "routes.distanceMeters,routes.duration,routes.staticDuration",
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
        destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
        travelMode,
        ...(trafficAware ? { routingPreference: "TRAFFIC_AWARE" } : {}),
        computeAlternativeRoutes: false,
        languageCode: "fr",
        units: "METRIC",
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      const status = response.status;
      throw new Error(status === 429 ? "google_routes_quota_exceeded"
        : status === 403 ? "google_routes_access_denied"
        : "google_routes_provider_unavailable");
    }
    const payload = await response.json() as {
      routes?: Array<{ distanceMeters?: number; duration?: string; staticDuration?: string }>;
    };
    const route = payload.routes?.[0];
    if (!route || !Number.isFinite(route.distanceMeters) || Number(route.distanceMeters) < 0) {
      throw new Error("google_routes_route_not_found");
    }
    return {
      distance: Number(route.distanceMeters),
      time: parseGoogleDuration(route.duration ?? route.staticDuration),
    };
  },
};

export function getRoutingProvider(providerKey: string): RoutingProvider {
  if (providerKey === "open_source_estimate") return openSourceEstimateProvider;
  if (providerKey === "google_maps") return googleMapsProvider;
  throw new Error("routing_provider_not_supported");
}

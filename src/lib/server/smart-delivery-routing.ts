import { isFiniteNumber } from "@/lib/server/smart-delivery-pricing";

export type GeoFeature = {
  type?: string;
  geometry?: { type?: string; coordinates?: unknown };
  properties?: Record<string, unknown>;
};

export type RoadRoute = { distance: number; time: number };

export interface RoutingProvider {
  key: string;
  apiKeyName: string;
  fetchIsochrones(lat: number, lng: number, apiKey: string, vehicle: string, maxMinutes: number): Promise<GeoFeature[]>;
  fetchRoute(origin: { lat: number; lng: number }, destination: { lat: number; lng: number }, apiKey: string, vehicle: string): Promise<RoadRoute>;
}

const graphHopperProvider: RoutingProvider = {
  key: "graphhopper",
  apiKeyName: "GRAPHHOPPER_API_KEY",

  async fetchIsochrones(lat, lng, apiKey, vehicle, maxMinutes) {
    const endpoint = new URL("https://graphhopper.com/api/1/isochrone");
    endpoint.searchParams.set("point", `${lat},${lng}`);
    endpoint.searchParams.set("time_limit", String(maxMinutes * 60));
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
  },

  async fetchRoute(origin, destination, apiKey, vehicle) {
    const endpoint = new URL("https://graphhopper.com/api/1/route");
    endpoint.searchParams.set("point", `${origin.lat},${origin.lng}`);
    endpoint.searchParams.append("point", `${destination.lat},${destination.lng}`);
    endpoint.searchParams.set("profile", vehicle);
    endpoint.searchParams.set("points_encoded", "false");
    endpoint.searchParams.set("key", apiKey);
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error("routing_provider_unavailable");
    const payload = await response.json() as { paths?: Array<{ distance?: number; time?: number }> };
    const route = payload.paths?.[0];
    if (!route || !isFiniteNumber(route.distance) || !isFiniteNumber(route.time)) {
      throw new Error("routing_result_unavailable");
    }
    return { distance: route.distance, time: route.time };
  },
};

export function getRoutingProvider(providerKey: string): RoutingProvider {
  if (providerKey === "graphhopper") return graphHopperProvider;
  throw new Error("routing_provider_not_supported");
}

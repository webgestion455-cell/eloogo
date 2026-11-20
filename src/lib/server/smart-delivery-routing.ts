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
 * Zero-cost, keyless estimate using geodesic distance and conservative urban
 * speed assumptions. It is intentionally labelled an estimate, not a road route.
 * No external routing API, paid plan, or provider key is required.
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

export function getRoutingProvider(providerKey: string): RoutingProvider {
  if (providerKey === "open_source_estimate") return openSourceEstimateProvider;
  throw new Error("routing_provider_not_supported");
}

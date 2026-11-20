import { isFiniteNumber } from "@/lib/server/smart-delivery-pricing";
import type { GeoFeature } from "@/lib/server/smart-delivery-geo";

export type GeocodedLocation = {
  lat: number;
  lng: number;
  properties: Record<string, unknown>;
  query: string;
};

export interface GeocodingProvider {
  key: string;
  geocode(address: string, city: string, country: string): Promise<GeocodedLocation>;
}

const photonProvider: GeocodingProvider = {
  key: "photon",
  async geocode(address, city, country) {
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
    return { lat: coordinates[1], lng: coordinates[0], properties: feature?.properties ?? {}, query };
  },
};

export function getGeocodingProvider(providerKey: string): GeocodingProvider {
  if (providerKey === "photon") return photonProvider;
  throw new Error("geocoding_provider_not_supported");
}

import { afterEach, describe, expect, it, vi } from "vitest";
import { pointInsideGeoJson } from "@/lib/server/smart-delivery-geo";
import { calculateDeliveryPrice } from "@/lib/server/smart-delivery-pricing";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("Smart Delivery geospatial coverage", () => {
  const square = {
    type: "Polygon",
    coordinates: [[[2, 6], [3, 6], [3, 7], [2, 7], [2, 6]]],
  };

  it("matches a destination inside a generated polygon", () => {
    expect(pointInsideGeoJson([2.5, 6.5], square)).toBe(true);
  });

  it("rejects a destination outside a generated polygon", () => {
    expect(pointInsideGeoJson([4, 6.5], square)).toBe(false);
  });

  it("supports multipolygon coverage", () => {
    expect(pointInsideGeoJson([8.5, 8.5], {
      type: "MultiPolygon",
      coordinates: [
        [[[2, 6], [3, 6], [3, 7], [2, 7], [2, 6]]],
        [[[8, 8], [9, 8], [9, 9], [8, 9], [8, 8]]],
      ],
    })).toBe(true);
  });
});

describe("Smart Delivery pricing", () => {
  const config = {
    base_fee: 100,
    cost_per_km: 50,
    cost_per_minute: 10,
    margin_percent: 10,
    minimum_fee: 0,
    maximum_fee: 1000,
  };

  it("breaks down distance, time, operating cost and margin without double counting", () => {
    const result = calculateDeliveryPrice(config, 5000, 600000, 0, "XOF");
    expect(result.fee).toBe(495);
    expect(result.breakdown.route_distance_cost).toBe(250);
    expect(result.breakdown.time_cost).toBe(100);
    expect(result.breakdown.operating_cost).toBe(350);
    expect(result.breakdown.margin_amount).toBe(45);
  });

  it("uses a fresh country fuel observation and vehicle consumption without double counting", () => {
    const result = calculateDeliveryPrice({
      base_fee: 100,
      cost_per_km: null,
      use_fuel_observation: true,
      fuel_consumption_l_per_100km: 5,
      maintenance_cost_per_km: 10,
      cost_per_minute: 10,
      margin_percent: 0,
    }, 5000, 600000, 0, "XOF", null, {
      value: 700,
      source_name: "National fuel price bulletin",
      source_url: "https://example.gov/fuel",
      observed_at: "2026-11-20T12:00:00.000Z",
      currency: "XOF",
    });
    expect(result.fee).toBe(425);
    expect(result.breakdown.fuel_cost_per_km).toBe(35);
    expect(result.breakdown.maintenance_cost_per_km).toBe(10);
  });



  it("prices diesel from its own country observation", () => {
    const result = calculateDeliveryPrice({
      base_fee: 100,
      cost_per_km: null,
      use_fuel_observation: true,
      fuel_consumption_l_per_100km: 8,
      maintenance_cost_per_km: 5,
      cost_per_minute: 0,
    }, 10_000, 0, 0, "XOF", null, {
      value: 765,
      source_name: "BCEAO",
      source_url: "https://www.bceao.int/",
      observed_at: "2026-10-08T00:00:00.000Z",
      currency: "XOF",
    });
    expect(result.breakdown.fuel_price_per_liter).toBe(765);
    expect(result.breakdown.fuel_cost_per_km).toBe(61.2);
    expect(result.fee).toBe(762);
  });

  it("rejects fuel-based pricing when the source observation is stale or absent", () => {
    expect(() => calculateDeliveryPrice({
      base_fee: 100,
      cost_per_km: null,
      use_fuel_observation: true,
      fuel_consumption_l_per_100km: 5,
      maintenance_cost_per_km: 10,
      cost_per_minute: 10,
    }, 5000, 600000, 0, "XOF")).toThrow("delivery_economic_data_stale");
  });

  it("respects the lower of merchant and country maximums", () => {
    const result = calculateDeliveryPrice(config, 5000, 600000, 0, "XOF", 400);
    expect(result.fee).toBe(400);
  });

  it("applies free delivery after the order threshold", () => {
    const result = calculateDeliveryPrice({
      ...config,
      minimum_fee: 150,
      free_delivery_min_order: 5000,
    }, 5000, 600000, 5000, "XOF");
    expect(result.fee).toBe(0);
    expect(result.breakdown.free_delivery_applied).toBe(true);
  });

  it("rejects contradictory minimum and maximum fees", () => {
    expect(() => calculateDeliveryPrice({
      ...config,
      minimum_fee: 700,
      maximum_fee: 600,
    }, 1000, 120000, 0, "XOF")).toThrow("delivery_pricing_limits_invalid");
  });
});

describe("Free Smart Delivery routing", () => {
  it("builds three local coverage polygons without an API key", async () => {
    const { getRoutingProvider } = await import("@/lib/server/smart-delivery-routing");
    const provider = getRoutingProvider("open_source_estimate");
    const zones = await provider.fetchIsochrones(6.37, 2.39, "scooter", 15);
    expect(zones).toHaveLength(3);
    expect(zones.every((zone) => zone.geometry?.type === "Polygon")).toBe(true);
    expect(zones.map((zone) => zone.properties?.bucket)).toEqual([1, 2, 3]);
  });



  it("uses Google Routes road distance and traffic-aware duration when configured", async () => {
    vi.stubEnv("GOOGLE_MAPS_API_KEY", "test-google-key");
    const mockFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      routes: [{ distanceMeters: 12450, duration: "900s", staticDuration: "720s" }],
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", mockFetch);
    const { getRoutingProvider } = await import("@/lib/server/smart-delivery-routing");
    const route = await getRoutingProvider("google_maps").fetchRoute(
      { lat: 6.37, lng: 2.39 }, { lat: 6.38, lng: 2.40 }, "car",
    );
    expect(route).toEqual({ distance: 12450, time: 900000 });
    const request = mockFetch.mock.calls[0];
    expect(request?.[1]?.headers).toMatchObject({
      "X-Goog-Api-Key": "test-google-key",
      "X-Goog-FieldMask": "routes.distanceMeters,routes.duration,routes.staticDuration",
    });
    expect(JSON.parse(String(request?.[1]?.body)).routingPreference).toBe("TRAFFIC_AWARE");
  });

  it("does not silently fall back to straight-line routing when the Google key is missing", async () => {
    vi.stubEnv("GOOGLE_MAPS_API_KEY", "");
    const { getRoutingProvider } = await import("@/lib/server/smart-delivery-routing");
    await expect(getRoutingProvider("google_maps").fetchRoute(
      { lat: 6.37, lng: 2.39 }, { lat: 6.38, lng: 2.40 }, "car",
    )).rejects.toThrow("google_maps_api_key_missing");
  });

  it("estimates route distance and duration locally", async () => {
    const { getRoutingProvider } = await import("@/lib/server/smart-delivery-routing");
    const route = await getRoutingProvider("open_source_estimate").fetchRoute(
      { lat: 6.37, lng: 2.39 },
      { lat: 6.38, lng: 2.40 },
      "scooter",
    );
    expect(route.distance).toBeGreaterThan(0);
    expect(route.time).toBeGreaterThan(0);
  });
});

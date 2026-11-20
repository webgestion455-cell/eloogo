import { describe, expect, it } from "vitest";
import { calculateDeliveryPrice, pointInsideGeoJson } from "@/lib/server/smart-delivery-engine";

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

import { describe, expect, it } from "vitest";
import { getProductAvailability } from "@/modules/sites/product-availability";

describe("getProductAvailability", () => {
  it("marks an item with positive stock as available", () => {
    expect(getProductAvailability({ quantity: "4", status: "en stock" })).toEqual({
      available: true,
      label: "Disponible",
      quantity: 4,
    });
  });

  it("never advertises an item with zero stock as available", () => {
    expect(getProductAvailability({ quantity: "0", status: "en stock" })).toEqual({
      available: false,
      label: "Rupture de stock",
      quantity: 0,
    });
  });

  it("respects an explicit out-of-stock status", () => {
    expect(getProductAvailability({ status: "rupture" }).available).toBe(false);
  });

  it("does not promise availability for legacy records without stock information", () => {
    expect(getProductAvailability({ description: "Article ancien" })).toEqual({
      available: false,
      label: "Disponibilité à confirmer",
      quantity: null,
    });
  });

  it("recognizes archived items and malformed quantities safely", () => {
    expect(getProductAvailability({ status: "archivé", quantity: "abc" })).toMatchObject({
      available: false,
      label: "Produit archivé",
      quantity: null,
    });
  });
});

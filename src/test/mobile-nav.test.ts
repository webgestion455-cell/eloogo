import { describe, expect, it } from "vitest";
import { bottomNavFor } from "@/modules/registry";

describe("responsive mobile navigation", () => {
  it("prioritizes the operational destinations for commerce", () => {
    const items = ["dashboard", "site", "commerce-orders", "delivery", "driver", "product", "sale", "stock"]
      .map((key) => ({ key }));
    expect(bottomNavFor(items, "commerce").map((item) => item.key)).toEqual([
      "dashboard", "commerce-orders", "delivery", "driver",
    ]);
  });

  it("uses every available permission without leaving empty navigation columns", () => {
    const items = [{ key: "product" }, { key: "delivery" }];
    expect(bottomNavFor(items, "commerce").map((item) => item.key)).toEqual(["delivery", "product"]);
  });

  it("never shows more than four destinations before the More menu", () => {
    const items = ["dashboard", "orders", "kitchen", "menu", "cash", "delivery", "customers"]
      .map((key) => ({ key }));
    expect(bottomNavFor(items, "restaurant")).toHaveLength(4);
  });
});

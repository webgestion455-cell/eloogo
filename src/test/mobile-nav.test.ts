import { describe, expect, it } from "vitest";
import { bottomNavFor } from "@/modules/registry";

describe("responsive mobile navigation", () => {
  it("prioritizes actual commerce destinations rather than stale navigation IDs", () => {
    const items = ["dashboard", "site", "commerce-orders", "delivery", "driver", "product", "sale", "stock"]
      .map((key) => ({ key }));
    expect(bottomNavFor(items, "commerce").map((item) => item.key)).toEqual([
      "dashboard", "commerce-orders", "product", "stock",
    ]);
  });

  it("prioritizes actual school workflow IDs", () => {
    const items = ["dashboard", "student", "attendance", "class", "grade", "fee", "site"].map((key) => ({ key }));
    expect(bottomNavFor(items, "school").map((item) => item.key)).toEqual([
      "dashboard", "student", "attendance", "class",
    ]);
  });

  it("falls back to allowed items when a sector module is unavailable", () => {
    const items = [{ key: "product" }, { key: "delivery" }];
    expect(bottomNavFor(items, "commerce").map((item) => item.key)).toEqual(["product", "delivery"]);
  });

  it("never shows more than four destinations before the More menu", () => {
    const items = ["dashboard", "orders", "kitchen", "menu", "cash", "delivery", "customers"]
      .map((key) => ({ key }));
    expect(bottomNavFor(items, "restaurant").map((item) => item.key)).toEqual([
      "dashboard", "orders", "kitchen", "menu",
    ]);
  });
});
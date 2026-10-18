import { describe, expect, it } from "vitest";
import { featuredCatalogRecords, filterCatalogProducts, productCategory, relatedCatalogProducts, type CatalogProduct } from "@/modules/sites/product-catalog";

const products: CatalogProduct[] = [
  { id: "1", title: "Téléphone Alpha", amount: 200, data: { category: "Électronique", brand: "Alpha", sku: "TEL-1" } },
  { id: "2", title: "Écouteurs Alpha", amount: 40, data: { category: "Électronique", brand: "Alpha" } },
  { id: "3", title: "Chemise", amount: 25, data: { category: "Mode" } },
  { id: "4", title: "Accessoire", amount: 10, data: {} },
];

describe("featured product cards", () => {
  it("only selects product records so service and room cards cannot link to product detail routes", () => {
    const records = [
      { id: "service-1", kind: "service" },
      { id: "room-1", kind: "room" },
      { id: "product-1", kind: "product" },
      { id: "product-2", kind: "product" },
      { id: "product-3", kind: "product" },
      { id: "product-4", kind: "product" },
    ];
    expect(featuredCatalogRecords(records).map((record) => record.id)).toEqual(["product-1", "product-2", "product-3"]);
    expect(featuredCatalogRecords(records, 1).map((record) => record.id)).toEqual(["product-1"]);
    expect(featuredCatalogRecords(records, 0)).toEqual([]);
  });
});

describe("commerce product catalogue", () => {
  it("normalizes missing categories and filters by category", () => {
    expect(productCategory(products[3])).toBe("Autres");
    expect(filterCatalogProducts(products, { category: "Mode" }).map((p) => p.id)).toEqual(["3"]);
  });
  it("searches accents, SKU, brand and product text", () => {
    expect(filterCatalogProducts(products, { query: "electronique" }).map((p) => p.id)).toEqual(["1", "2"]);
    expect(filterCatalogProducts(products, { query: "tel-1" }).map((p) => p.id)).toEqual(["1"]);
    expect(filterCatalogProducts(products, { query: "alpha" }).map((p) => p.id)).toEqual(["1", "2"]);
  });
  it("sorts by numeric price", () => {
    expect(filterCatalogProducts(products, { sort: "price-asc" }).map((p) => p.id)).toEqual(["4", "3", "2", "1"]);
    expect(filterCatalogProducts(products, { sort: "price-desc" }).map((p) => p.id)).toEqual(["1", "2", "3", "4"]);
  });
  it("recommends similar products first and excludes the selected item", () => {
    expect(relatedCatalogProducts(products, "1").map((p) => p.id)).toEqual(["2"]);
    expect(relatedCatalogProducts(products, "3").every((p) => p.id !== "3")).toBe(true);
  });
  it("falls back to other products when the selected product is not in the catalogue payload", () => {
    expect(relatedCatalogProducts(products, "not-in-payload", 2).map((p) => p.id)).toEqual(["4", "3"]);
  });
});

describe("category-based storefront layout", () => {
  it("groups products by category, sorts headings and preserves order within a category", async () => {
    const { groupCatalogProducts } = await import("@/modules/sites/product-catalog");
    const grouped = groupCatalogProducts([products[0], products[2], products[1], products[3]]);
    expect(grouped.map((group) => group.category)).toEqual(["Autres", "Électronique", "Mode"]);
    expect(grouped[1].products.map((product) => product.id)).toEqual(["1", "2"]);
  });
});

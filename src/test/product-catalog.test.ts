import { describe, expect, it } from "vitest";
import { filterCatalogProducts, productCategory, relatedCatalogProducts, type CatalogProduct } from "@/modules/sites/product-catalog";

const products: CatalogProduct[] = [
  { id: "1", title: "Téléphone Alpha", amount: 200, data: { category: "Électronique", brand: "Alpha", sku: "TEL-1" } },
  { id: "2", title: "Écouteurs Alpha", amount: 40, data: { category: "Électronique", brand: "Alpha" } },
  { id: "3", title: "Chemise", amount: 25, data: { category: "Mode" } },
  { id: "4", title: "Accessoire", amount: 10, data: {} },
];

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
    expect(relatedCatalogProducts(products, "1").map((p) => p.id)).toEqual(["2", "4", "3"]);
    expect(relatedCatalogProducts(products, "3").every((p) => p.id !== "3")).toBe(true);
  });
});

export type CatalogProduct = {
  id: string;
  title: string;
  status?: string | null;
  amount?: number | null;
  data: Record<string, unknown>;
};

export type CatalogSort = "featured" | "price-asc" | "price-desc" | "name-asc";

export function productCategory(product: CatalogProduct): string {
  const raw = product.data.category ?? product.data.category_id ?? product.data.product_category;
  return typeof raw === "string" && raw.trim() ? raw.trim() : "Autres";
}

function productPrice(product: CatalogProduct): number {
  const value = Number(product.amount ?? product.data.price ?? 0);
  return Number.isFinite(value) ? value : 0;
}

function normalize(value: unknown): string {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr").trim();
}

export function filterCatalogProducts(
  products: CatalogProduct[],
  options: { query?: string; category?: string; sort?: CatalogSort },
): CatalogProduct[] {
  const query = normalize(options.query);
  const filtered = products.filter((product) => {
    const searchable = normalize([
      product.title, product.data.description, product.data.sku, product.data.barcode,
      product.data.brand, product.data.category, product.data.tags,
    ].join(" "));
    return (!query || searchable.includes(query))
      && (!options.category || productCategory(product) === options.category);
  });
  switch (options.sort ?? "featured") {
    case "price-asc":
      return filtered.sort((a, b) => productPrice(a) - productPrice(b) || a.title.localeCompare(b.title, "fr"));
    case "price-desc":
      return filtered.sort((a, b) => productPrice(b) - productPrice(a) || a.title.localeCompare(b.title, "fr"));
    case "name-asc":
      return filtered.sort((a, b) => a.title.localeCompare(b.title, "fr"));
    default:
      return filtered;
  }
}

/** Select only real product records for commerce/fashion featured cards. */
export function featuredCatalogRecords<T extends { kind: string }>(records: T[], limit = 3): T[] {
  return records.filter((record) => record.kind === "product").slice(0, Math.max(0, limit));
}

export function relatedCatalogProducts(products: CatalogProduct[], selectedId: string, limit = 4): CatalogProduct[] {
  const selected = products.find((product) => product.id === selectedId);
  const category = selected ? productCategory(selected) : undefined;
  const brand = selected ? normalize(selected.data.brand) : "";
  // The selected product can be resolved independently when the public catalogue is capped
  // or serialized differently. Still show useful alternatives instead of an empty section.
  const candidates = products.filter((product) => product.id !== selectedId).map((product) => ({
    product,
    score: selected
      ? (productCategory(product) === category ? 2 : 0) + (brand && normalize(product.data.brand) === brand ? 1 : 0)
      : 0,
  })).sort((a, b) => b.score - a.score || a.product.title.localeCompare(b.product.title, "fr"));
  const related = candidates.filter((candidate) => candidate.score > 0);
  return (related.length ? related : candidates).slice(0, Math.max(0, limit)).map(({ product }) => product);
}

/** Groups catalog entries by their display category. */
export function groupCatalogProducts(products: CatalogProduct[]): { category: string; products: CatalogProduct[] }[] {
  const groups = new Map<string, CatalogProduct[]>();
  for (const product of products) { const category = productCategory(product); const group = groups.get(category) ?? []; group.push(product); groups.set(category, group); }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, 'fr', { sensitivity: 'base' })).map(([category, groupedProducts]) => ({ category, products: groupedProducts }));
}

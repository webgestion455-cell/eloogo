import { Outlet, createFileRoute, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, BadgeCheck, Heart, MapPin, Package, Search, ShieldCheck, ShoppingBag, Store, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { getMarketplaceCatalog, getMarketplaceCategories, getMarketplaceStats, getMarketplaceStores } from "@/lib/marketplace.functions";
import { MarketplaceAddToCart } from "@/components/marketplace/AddToCartButton";
import { MarketplaceHeader, MarketplaceFooter } from "@/components/marketplace/MarketplaceChrome";
import { MarketplaceFavouriteButton, MarketplaceFavouritesProvider } from "@/components/marketplace/MarketplaceFavourites";

export const Route = createFileRoute("/marketplace")({
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === "string" ? search.q : "",
    category: typeof search.category === "string" ? search.category : "",
    sort: typeof search.sort === "string" && ["newest", "price-asc", "price-desc", "name"].includes(search.sort) ? search.sort : "newest",
    minPrice: typeof search.minPrice === "string" && /^\d+(?:\.\d+)?$/.test(search.minPrice) ? search.minPrice : "",
    maxPrice: typeof search.maxPrice === "string" && /^\d+(?:\.\d+)?$/.test(search.maxPrice) ? search.maxPrice : "",
    available: search.available === "1" ? "1" : "",
    seller: typeof search.seller === "string" && /^[0-9a-f-]{36}$/i.test(search.seller) ? search.seller : "",
    location: typeof search.location === "string" ? search.location.slice(0, 80) : "",
  }),
  loaderDeps: ({ search }) => ({ q: search.q, category: search.category, sort: search.sort, minPrice: search.minPrice, maxPrice: search.maxPrice, available: search.available, seller: search.seller, location: search.location }),
  loader: async ({ deps }) => {
    const [products, stores, categories, stats] = await Promise.all([
      getMarketplaceCatalog({ data: {
        search: deps.q, category: deps.category, sort: deps.sort,
        minPrice: deps.minPrice ? Number(deps.minPrice) : undefined,
        maxPrice: deps.maxPrice ? Number(deps.maxPrice) : undefined,
        availableOnly: deps.available === "1",
        sellerId: deps.seller || undefined,
        location: deps.location,
      } }),
      getMarketplaceStores({ data: { limit: 30 } }),
      getMarketplaceCategories(),
      getMarketplaceStats(),
    ]);
    return { products, stores, categories, stats };
  },
  head: () => ({
    meta: [
      { title: "ElooGo Marketplace — Les boutiques et produits de notre réseau" },
      { name: "description", content: "Explorez les produits des entreprises ElooGo et des vendeurs indépendants. Découvrez les boutiques, comparez les offres et commandez simplement." },
      { property: "og:title", content: "ElooGo Marketplace" },
      { property: "og:description", content: "Les boutiques et produits de notre réseau, réunis au même endroit." },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/marketplace" }],
  }),
  component: MarketplacePage,
});

const money = (amount: number | null, currency: string) => amount == null
  ? "Prix sur demande"
  : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(amount) + " " + currency;

function ProductLink({ product, children, className }: { product: any; children: React.ReactNode; className?: string }) {
  return <Link to="/marketplace/p/$productId" params={{ productId: product.id }} className={className}>{children}</Link>;
}

function MarketplacePage() {
  const activePath = useRouterState({ select: (state) => state.location.pathname });
  const initial = Route.useLoaderData();
  const routeSearch = Route.useSearch();
  const navigate = useNavigate({ from: "/marketplace" });
  const [products, setProducts] = useState(initial.products);
  const [stores, setStores] = useState(initial.stores);
  const [categories, setCategories] = useState(initial.categories);
  const [stats, setStats] = useState(initial.stats);
  const [hasMore, setHasMore] = useState(initial.products.length >= 60);
  const [loadingMore, setLoadingMore] = useState(false);
  const [minPrice, setMinPrice] = useState(routeSearch.minPrice);
  const [maxPrice, setMaxPrice] = useState(routeSearch.maxPrice);
  const [availableOnly, setAvailableOnly] = useState(routeSearch.available === "1");
  const [sellerFilter, setSellerFilter] = useState(routeSearch.seller);
  const [locationFilter, setLocationFilter] = useState(routeSearch.location);
  const query = routeSearch.q;
  const category = routeSearch.category || "all";
  const sort = routeSearch.sort;

  useEffect(() => {
    setProducts(initial.products);
    setStores(initial.stores);
    setCategories(initial.categories);
    setStats(initial.stats);
    setHasMore(initial.products.length >= 60);
  }, [initial.products, initial.stores, initial.categories, initial.stats]);
  if (activePath !== "/marketplace" && activePath !== "/marketplace/") return <Outlet />;

  useEffect(() => {
    setMinPrice(routeSearch.minPrice);
    setMaxPrice(routeSearch.maxPrice);
    setAvailableOnly(routeSearch.available === "1");
    setSellerFilter(routeSearch.seller);
    setLocationFilter(routeSearch.location);
  }, [routeSearch.minPrice, routeSearch.maxPrice, routeSearch.available, routeSearch.seller, routeSearch.location]);

  const visible = products.filter((product) => {
    const q = query.trim().toLocaleLowerCase("fr");
    return (!q || [product.title, product.tenantName, product.description, product.category].join(" ").toLocaleLowerCase("fr").includes(q))
      && (category === "all" || product.category.toLocaleLowerCase("fr") === category.toLocaleLowerCase("fr"));
  });
  const sortedVisible = visible; // The loader applies the selected server-side sort before local text/category filtering.

  function updateSearch(next: Record<string, string>) {
    void navigate({ search: (previous) => ({ ...previous, ...next }) });
  }

  async function loadMore() {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const result = await getMarketplaceCatalog({
        data: {
          search: query, category: category === "all" ? "" : category, offset: products.length, sort,
          minPrice: routeSearch.minPrice ? Number(routeSearch.minPrice) : undefined,
          maxPrice: routeSearch.maxPrice ? Number(routeSearch.maxPrice) : undefined,
          availableOnly: routeSearch.available === "1",
          sellerId: routeSearch.seller || undefined,
          location: routeSearch.location,
        },
      });
      setProducts((current) => {
        const seen = new Set(current.map((product) => product.id));
        return [...current, ...result.filter((product: any) => !seen.has(product.id))];
      });
      setHasMore(result.length >= 60);
    } catch {
      // Preserve the current catalogue and allow a safe retry.
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <MarketplaceFavouritesProvider>
    <main className="marketplace-shell marketplace-home min-h-screen bg-background text-foreground">
      <MarketplaceHeader query={query} suggestions={[...categories.map((item: any) => item.name), ...products.slice(0, 6).map((item: any) => item.title)]} />

      <section className="marketplace-editorial-hero border-b">
        <div className="mx-auto grid max-w-7xl items-center gap-9 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1.05fr_.95fr] lg:gap-14 lg:py-20">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-card px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[.16em] text-primary">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" /> Le commerce ElooGo
            </span>
            <h1 className="mt-6 text-4xl font-semibold leading-[1.04] tracking-[-.045em] sm:text-5xl lg:text-[3.7rem]">
              Le bon produit.
              <span className="block text-primary">La bonne boutique.</span>
              <span className="block">Au même endroit.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg">
              Découvrez les produits des entreprises ElooGo et des vendeurs indépendants. Une expérience claire pour explorer, choisir et acheter en toute simplicité.
            </p>
            <div className="marketplace-hero-actions mt-8 flex flex-wrap gap-3">
              <Button asChild className="h-12 rounded-full px-6"><Link to="/marketplace#catalogue">Explorer le catalogue <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
              <Button asChild variant="outline" className="h-12 rounded-full px-6"><Link to="/marketplace/vendre">Présenter ma boutique</Link></Button>
            </div>
            <div className="mt-8 grid max-w-lg grid-cols-3 gap-3 border-y border-border/70 py-4">
              <div><p className="text-2xl font-semibold tabular-nums sm:text-3xl">{stats.products.toLocaleString("fr-FR")}</p><p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground sm:text-xs">Produits publiés</p></div>
              <div><p className="text-2xl font-semibold tabular-nums sm:text-3xl">{stats.verifiedSellers.toLocaleString("fr-FR")}</p><p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground sm:text-xs">Vendeurs vérifiés</p></div>
              <div><p className="text-2xl font-semibold tabular-nums sm:text-3xl">{stats.categories.toLocaleString("fr-FR")}</p><p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground sm:text-xs">Catégories</p></div>
            </div>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-primary" /> Vendeurs contrôlés</span>
              <span className="inline-flex items-center gap-1.5"><Truck className="h-4 w-4 text-primary" /> Livraison selon vendeur</span>
              <span className="inline-flex items-center gap-1.5"><Store className="h-4 w-4 text-primary" /> Entreprises et boutiques partenaires</span>
            </div>
          </div>

          <div className="marketplace-hero-editorial-grid">
            {products.slice(0, 4).map((product, index) => (
              <ProductLink key={product.id} product={product} className={"marketplace-hero-product marketplace-hero-product-" + index}>
                <div className="aspect-[4/3] overflow-hidden bg-muted">
                  {product.image ? <img src={product.image} alt={product.title} loading={index < 2 ? "eager" : "lazy"} className="h-full w-full object-cover transition duration-500 hover:scale-[1.03]" /> : <div className="grid h-full place-items-center"><Package className="h-8 w-8 text-muted-foreground/45" /></div>}
                </div>
                <div className="p-3"><p className="line-clamp-1 text-sm font-semibold">{product.title}</p><p className="mt-1 text-xs text-muted-foreground">{product.tenantName}</p></div>
              </ProductLink>
            ))}
            {!products.length && (
              <div className="col-span-2 grid min-h-56 place-items-center rounded-3xl border bg-card p-8 text-center">
                <div><ShoppingBag className="mx-auto h-9 w-9 text-primary/70" /><p className="mt-3 font-semibold">Votre prochaine découverte commence ici</p><p className="mt-1 text-sm text-muted-foreground">Le catalogue évolue avec les boutiques du réseau.</p></div>
              </div>
            )}
          </div>
        </div>
      </section>

      <section id="catalogue" className="mx-auto max-w-7xl px-4 py-11 sm:px-6 sm:py-15">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.16em] text-primary">La sélection du moment</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Explorer les produits</h2>
            <p className="mt-2 text-sm text-muted-foreground">{visible.length} produit{visible.length > 1 ? "s" : ""} affiché{visible.length > 1 ? "s" : ""}</p>
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-muted-foreground">
            <span className="sr-only">Trier les produits</span>
            <select aria-label="Trier les produits" value={sort} onChange={(event) => updateSearch({ sort: event.target.value })} className="h-10 rounded-full border border-border bg-card px-3 text-sm text-foreground">
              <option value="newest">Nouveautés</option><option value="price-asc">Prix croissant</option><option value="price-desc">Prix décroissant</option><option value="name">Nom A à Z</option>
            </select>
          </label>
        </div>

        <form onSubmit={(event) => {
          event.preventDefault();
          if (minPrice.trim() && maxPrice.trim() && Number(minPrice) > Number(maxPrice)) { toast.error("Le prix minimum doit être inférieur au prix maximum."); return; }
          updateSearch({
            minPrice: minPrice.trim(), maxPrice: maxPrice.trim(),
            available: availableOnly ? "1" : "",
            seller: sellerFilter, location: locationFilter.trim(),
          });
        }} className="mt-5 grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.3fr_1.3fr_auto_auto] lg:items-end">
          <label className="space-y-1.5 text-xs font-medium text-muted-foreground">Prix minimum
            <input type="number" min="0" step="1" value={minPrice} onChange={(event) => setMinPrice(event.target.value)} placeholder="0" className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground" />
          </label>
          <label className="space-y-1.5 text-xs font-medium text-muted-foreground">Prix maximum
            <input type="number" min="0" step="1" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} placeholder="Sans limite" className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground" />
          </label>
          <label className="space-y-1.5 text-xs font-medium text-muted-foreground">Boutique
            <select value={sellerFilter} onChange={(event) => setSellerFilter(event.target.value)} className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground">
              <option value="">Toutes les boutiques</option>
              {stores.map((store) => <option key={store.id} value={store.id}>{store.storeName}</option>)}
            </select>
          </label>
          <label className="space-y-1.5 text-xs font-medium text-muted-foreground">Localisation
            <input value={locationFilter} onChange={(event) => setLocationFilter(event.target.value)} maxLength={80} placeholder="Ville ou pays" className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground" />
          </label>
          <label className="flex min-h-10 items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={availableOnly} onChange={(event) => setAvailableOnly(event.target.checked)} className="h-4 w-4 accent-[var(--primary)]" /> En stock
          </label>
          <div className="flex gap-2">
            <Button type="submit" className="h-10 rounded-full px-4">Filtrer</Button>
            <Button type="button" variant="outline" className="h-10 rounded-full px-4" onClick={() => {
              setMinPrice(""); setMaxPrice(""); setAvailableOnly(false); setSellerFilter(""); setLocationFilter("");
              void navigate({ search: (previous) => ({ ...previous, minPrice: "", maxPrice: "", available: "", seller: "", location: "" }) });
            }}>Effacer</Button>
          </div>
        </form>

        {categories.length > 0 && (
          <div className="marketplace-category-tiles mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-label="Explorer les catégories">
            {[{ name: "all", count: 0 }, ...categories].map((item: any) => (
              <button type="button" key={item.name} aria-pressed={category === item.name} onClick={() => updateSearch({ category: item.name === "all" ? "" : item.name })} className={"marketplace-category-tile min-h-[5.25rem] rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition " + (category === item.name ? "is-active border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:border-primary/50 hover:bg-muted/60")}>
                <span className="block leading-snug">{item.name === "all" ? "Toutes les catégories" : item.name}</span><span className="mt-2 block text-[11px] font-medium opacity-70">{item.name === "all" ? `${stats.products} produits` : `${item.count} produits`}</span>
              </button>
            ))}
          </div>
        )}

        <div className="marketplace-product-grid mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5">
          {sortedVisible.map((product) => (
            <article key={product.id} className="marketplace-product-card group relative min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
              <ProductLink product={product} className="block">
                <div className="marketplace-product-image relative aspect-square overflow-hidden bg-muted">
                  {product.image ? <img src={product.image} alt={product.title} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" /> : <div className="grid h-full place-items-center"><ShoppingBag className="h-10 w-10 text-muted-foreground/45" /></div>}
                  {product.category && <span className="absolute left-2 top-2 max-w-[80%] truncate rounded-full border border-border/70 bg-card/95 px-2.5 py-1 text-[10px] font-semibold text-foreground">{product.category}</span>}
                </div>
                <div className="p-3 sm:p-4">
                  <h3 className="line-clamp-2 min-h-10 text-sm font-medium leading-5">{product.title}</h3>
                  <p className="mt-2 text-base font-semibold text-primary">{money(product.amount, product.currency)}</p>
                  <p className={"mt-1 text-xs font-medium " + (product.available ? "text-emerald-700 dark:text-emerald-400" : "text-destructive")}>{product.available ? "Disponible" : "Indisponible"}</p>
                  <p className="mt-2 flex items-center gap-1 truncate text-xs text-muted-foreground"><Store className="h-3 w-3 shrink-0" />{product.tenantName}</p>
                  {(product.sellerCity || product.sellerCountry) && <p className="mt-1 truncate text-[11px] text-muted-foreground">{[product.sellerCity, product.sellerCountry].filter(Boolean).join(", ")}</p>}
                  {product.sellerVerified && <span className="mt-2 inline-flex items-center gap-1 text-[10px] font-semibold text-primary"><BadgeCheck className="h-3 w-3" /> Vendeur vérifié</span>}
                </div>
              </ProductLink>
              <MarketplaceFavouriteButton productId={product.id} tenantId={product.sourceType === "eloogo" ? product.tenantId : null} sellerId={product.sourceType === "external" ? product.sellerId : null} />
              <div className="border-t border-border px-3 py-2.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-medium text-muted-foreground">{product.sourceType === "eloogo" ? "Boutique ElooGo" : "Vendeur partenaire"}</span>
                  {product.sourceType === "eloogo"
                    ? <Link to="/marketplace/boutique/$slug" params={{ slug: product.tenantSlug }} className="shrink-0 text-xs font-semibold text-primary hover:underline">Boutique</Link>
                    : <Link to="/marketplace/boutique/$slug" params={{ slug: product.tenantSlug }} className="shrink-0 text-xs font-semibold text-primary hover:underline">Boutique</Link>}
                </div>
                <MarketplaceAddToCart productId={product.id} compact disabled={product.amount == null || !product.available} cartItem={{ product_id: product.id, tenant_id: product.sourceType === "eloogo" ? product.tenantId : null, seller_id: product.sourceType === "external" ? product.sellerId : null, title: product.title, price: Number(product.amount ?? 0), currency: product.currency, image: product.image, seller_name: product.tenantName, seller_slug: product.tenantSlug, source_type: product.sourceType, shipping_fee: 0, available_quantity: product.quantity, available: product.available }} />
              </div>
            </article>
          ))}
        </div>

        {hasMore && visible.length > 0 && (
          <div className="mt-9 text-center"><Button variant="outline" disabled={loadingMore} onClick={() => void loadMore()} className="min-h-11 rounded-full px-8">{loadingMore ? "Chargement…" : "Afficher plus de produits"}</Button></div>
        )}
        {visible.length === 0 && (
          <div className="mt-8 rounded-3xl border border-dashed bg-card px-6 py-12 text-center">
            <Search className="mx-auto h-8 w-8 text-muted-foreground" />
            <h3 className="mt-3 font-semibold">Aucun produit trouvé</h3>
            <p className="mt-1 text-sm text-muted-foreground">Essayez un autre terme ou une autre catégorie.</p>
            <Button variant="outline" className="mt-4 rounded-full" onClick={() => void navigate({ search: { q: "", category: "", sort: "newest", minPrice: "", maxPrice: "", available: "", seller: "", location: "" } })}>Réinitialiser les filtres</Button>
          </div>
        )}
      </section>

      {stores.length > 0 && (
        <section className="marketplace-stores-section border-y border-border bg-muted/45">
          <div className="mx-auto max-w-7xl px-4 py-11 sm:px-6 sm:py-14">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div><p className="text-xs font-semibold uppercase tracking-[.16em] text-primary">Rencontres commerciales</p><h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Boutiques à découvrir</h2><p className="mt-2 text-sm text-muted-foreground">Des boutiques actives et vérifiées du réseau ElooGo.</p></div>
              <Link to="/marketplace/vendre" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-primary">Devenir vendeur <ArrowRight className="h-4 w-4" /></Link>
            </div>
            <div className="marketplace-store-grid mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
              {stores.slice(0, 8).map((store) => (
                <Link key={store.id} to="/marketplace/boutique/$slug" params={{ slug: store.storeSlug }} className="group min-w-0 overflow-hidden rounded-2xl border border-border bg-card transition hover:-translate-y-0.5 hover:shadow-soft">
                  <div className="aspect-[16/8] overflow-hidden bg-muted">{store.bannerUrl ? <img src={store.bannerUrl} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" /> : <div className="grid h-full place-items-center"><Store className="h-7 w-7 text-muted-foreground/45" /></div>}</div>
                  <div className="p-3 sm:p-4">
                    <div className="flex items-center gap-2">
                      <div className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-background">{store.logoUrl ? <img src={store.logoUrl} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Store className="h-4 w-4 text-muted-foreground" />}</div>
                      <p className="min-w-0 flex-1 truncate text-sm font-semibold">{store.storeName}</p>
                      {store.verifiedAt && <BadgeCheck className="h-4 w-4 shrink-0 text-primary" aria-label="Vendeur vérifié" />}
                    </div>
                    <p className="mt-2 flex items-center gap-1 truncate text-xs text-muted-foreground"><MapPin className="h-3 w-3 shrink-0" />{[store.city, store.country].filter(Boolean).join(", ") || (store.sellerType === "eloogo" ? "Entreprise ElooGo" : "Vendeur partenaire")}</p>
                    <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary">Voir la boutique <ArrowRight className="h-3 w-3" /></span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <section id="avantages" className="border-t border-border bg-card">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-11 sm:px-6 sm:py-14 md:grid-cols-3">
          {[
            { icon: ShieldCheck, title: "Des boutiques actives", text: "Les boutiques du réseau et les vendeurs partenaires disposent d’un espace commercial dédié." },
            { icon: Truck, title: "Des conditions transparentes", text: "Les modalités de livraison et de paiement sont précisées au fil du parcours de commande." },
            { icon: Heart, title: "Une découverte plus simple", text: "Recherchez un produit, explorez les boutiques et retrouvez votre panier au même endroit." },
          ].map((item) => <div key={item.title}><item.icon className="h-6 w-6 text-primary" /><h3 className="mt-4 font-semibold">{item.title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{item.text}</p></div>)}
        </div>
      </section>
      <MarketplaceFooter />
    </main>
    </MarketplaceFavouritesProvider>
  );
}

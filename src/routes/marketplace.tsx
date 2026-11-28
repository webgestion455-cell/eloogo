import { Outlet, createFileRoute, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, BadgeCheck, Heart, MapPin, Package, Search, ShieldCheck, ShoppingBag, Store, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { getMarketplaceCatalog, getMarketplaceCategories, getMarketplaceStats, getMarketplaceStores } from "@/lib/marketplace.functions";
import { MarketplacePublicLayout } from "@/components/marketplace/MarketplaceLayouts";
import { MarketplaceProductCard } from "@/components/marketplace/MarketplaceProductCard";
import { MarketplaceFavouritesProvider } from "@/components/marketplace/MarketplaceFavourites";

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
  useEffect(() => {
    setMinPrice(routeSearch.minPrice);
    setMaxPrice(routeSearch.maxPrice);
    setAvailableOnly(routeSearch.available === "1");
    setSellerFilter(routeSearch.seller);
    setLocationFilter(routeSearch.location);
  }, [routeSearch.minPrice, routeSearch.maxPrice, routeSearch.available, routeSearch.seller, routeSearch.location]);

  if (activePath !== "/marketplace" && activePath !== "/marketplace/") return <Outlet />;

  const visible = products.filter((product) => {
    const q = query.trim().toLocaleLowerCase("fr");
    return (!q || [product.title, product.tenantName, product.description, product.category].join(" ").toLocaleLowerCase("fr").includes(q))
      && (category === "all" || product.category.toLocaleLowerCase("fr") === category.toLocaleLowerCase("fr"));
  });
  const sortedVisible = visible; // The loader applies the selected server-side sort before local text/category filtering.
  const heroProduct = products.find((product: any) => typeof product.image === "string" && product.image.startsWith("https://")) ?? products[0];
  const discoveryMode = !query.trim() && category === "all" && sort === "newest";
  const editorialProducts = discoveryMode ? products.slice(1, 4) : [];
  const editorialIds = new Set(editorialProducts.map((product: any) => product.id));
  const promotionalProducts = discoveryMode ? products.filter((product: any) => {
    const oldPrice = Number(product.compareAtPrice ?? product.compare_at_price ?? 0);
    const currentPrice = Number(product.amount ?? product.price ?? 0);
    return product.id !== heroProduct?.id && !editorialIds.has(product.id) && oldPrice > currentPrice && currentPrice > 0;
  }).slice(0, 4) : [];
  const promotionalIds = new Set(promotionalProducts.map((product: any) => product.id));
  const catalogueProducts = discoveryMode
    ? visible.filter((product: any) => !editorialIds.has(product.id) && !promotionalIds.has(product.id))
    : visible;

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
    <MarketplacePublicLayout query={query} suggestions={[...categories.map((item: any) => item.name), ...products.slice(0, 6).map((item: any) => item.title)]}>
    <main className="marketplace-home bg-background text-foreground">

      <section className="marketplace-premium-hero relative isolate min-h-[520px] overflow-hidden bg-[#171316] text-white sm:min-h-[590px] lg:min-h-[640px]">
        {heroProduct?.image && <img aria-hidden="true" src={heroProduct.image} alt="" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover object-center" />}
        <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(90deg,rgba(18,14,17,.94)_0%,rgba(18,14,17,.78)_42%,rgba(18,14,17,.24)_100%)]" />
        <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(0deg,rgba(18,14,17,.64)_0%,transparent_52%)]" />
        <div className="relative mx-auto grid min-h-[520px] max-w-7xl items-center gap-8 px-4 py-14 sm:min-h-[590px] sm:px-6 sm:py-16 lg:min-h-[640px] lg:grid-cols-[minmax(0,1.08fr)_minmax(260px,.72fr)] lg:gap-12 lg:py-20">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3.5 py-2 text-[10px] font-semibold uppercase tracking-[.2em] text-white/90 backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-[#e8c9a7]" /> ElooGo Marketplace · Découvrir autrement
            </span>
            <h1 className="mt-7 max-w-2xl font-display text-[2.65rem] font-medium leading-[1.02] tracking-[-.055em] sm:text-6xl lg:text-[4.35rem]">
              Le commerce,
              <span className="mt-1 block text-[#e8c9a7]">avec du caractère.</span>
            </h1>
            <p className="mt-6 max-w-xl text-sm leading-7 text-white/80 sm:text-base sm:leading-8">
              Des produits choisis parmi les boutiques actives et les vendeurs indépendants. Explorez, comparez et commandez en toute simplicité.
            </p>
            <form action="/marketplace" method="get" role="search" className="mt-8 flex max-w-xl items-center gap-2 rounded-2xl border border-white/20 bg-white p-2 shadow-2xl shadow-black/20 sm:rounded-full">
              <Search className="ml-3 h-5 w-5 shrink-0 text-slate-500" />
              <input type="search" name="q" placeholder="Que recherchez-vous aujourd’hui ?" aria-label="Rechercher un produit ou une boutique" className="h-11 min-w-0 flex-1 bg-transparent px-1 text-sm text-slate-900 outline-none placeholder:text-slate-500" />
              <button type="submit" className="h-11 shrink-0 rounded-xl bg-[#211a1f] px-5 text-sm font-semibold text-white transition hover:bg-[#392b34] sm:rounded-full">Rechercher</button>
            </form>
            <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3 text-xs font-medium text-white/75">
              <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[#e8c9a7]" /> Boutiques actives</span>
              <span className="inline-flex items-center gap-2"><Truck className="h-4 w-4 text-[#e8c9a7]" /> Livraison selon vendeur</span>
              <span className="inline-flex items-center gap-2"><Heart className="h-4 w-4 text-[#e8c9a7]" /> Favoris sans compte</span>
            </div>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild className="h-12 rounded-full bg-[#e8c9a7] px-7 font-semibold text-[#211a1f] hover:bg-[#f0d8bc]"><Link to="/marketplace#catalogue">Explorer la sélection <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
              <Button asChild variant="outline" className="h-12 rounded-full border-white/35 bg-white/5 px-7 text-white hover:bg-white/15 hover:text-white"><Link to="/marketplace/vendre">Ouvrir une boutique</Link></Button>
            </div>
          </div>
          {heroProduct && <aside className="hidden justify-self-end lg:block">
            <Link to="/marketplace/p/$productId" params={{ productId: heroProduct.id }} className="group block w-[290px] overflow-hidden rounded-[1.75rem] border border-white/25 bg-white/10 p-2 shadow-2xl shadow-black/35 backdrop-blur-md transition duration-500 hover:-translate-y-1 xl:w-[340px]">
              <div className="aspect-[4/5] overflow-hidden rounded-[1.25rem] bg-black/20">
                {heroProduct.image && <img src={heroProduct.image} alt={heroProduct.title} className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.04]" />}
              </div>
              <div className="flex items-end justify-between gap-3 p-3">
                <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#e8c9a7]">À découvrir</p><p className="mt-1 line-clamp-2 text-sm font-semibold text-white">{heroProduct.title}</p><p className="mt-1 truncate text-xs text-white/65">{heroProduct.tenantName}</p></div>
                <span className="shrink-0 text-sm font-semibold text-[#e8c9a7]">{money(heroProduct.amount ?? null, heroProduct.currency)}</span>
              </div>
            </Link>
          </aside>}
        </div>
      </section>

      {editorialProducts.length > 0 && <section className="border-b border-border bg-background">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
          <div className="grid items-end gap-5 lg:grid-cols-[.72fr_1.28fr] lg:gap-12">
            <div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-primary">La sélection ElooGo</p><h2 className="mt-3 max-w-md font-display text-3xl font-medium leading-tight tracking-tight sm:text-4xl">Les nouveautés à découvrir</h2><p className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">Une sélection issue des derniers produits réellement publiés par les boutiques éligibles.</p></div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">{editorialProducts.map((product: any) => <MarketplaceProductCard key={product.id} product={product} />)}</div>
          </div>
        </div>
      </section>}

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
          <div className="marketplace-category-tiles mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-label="Explorer les univers">
            {[{ name: "all", count: 0 }, ...categories].map((item: any) => {
              const representative = item.name === "all" ? heroProduct : products.find((product: any) => product.category?.toLocaleLowerCase("fr") === item.name.toLocaleLowerCase("fr") && product.image);
              return <button type="button" key={item.name} aria-pressed={category === item.name} onClick={() => updateSearch({ category: item.name === "all" ? "" : item.name })} className={"marketplace-category-tile group relative min-h-[7.5rem] overflow-hidden rounded-2xl border text-left text-sm font-semibold transition sm:min-h-[9rem] " + (category === item.name ? "is-active border-primary ring-2 ring-primary/30" : "border-border hover:border-primary/50")}>
                {representative?.image && <img src={representative.image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-105" />}
                <span className="absolute inset-0 bg-gradient-to-t from-[#171316]/90 via-[#171316]/30 to-[#171316]/5" />
                <span className="relative flex h-full min-h-[7.5rem] flex-col justify-end p-3 text-white sm:min-h-[9rem] sm:p-4">
                  <span className="block leading-snug">{item.name === "all" ? "Tous les univers" : item.name}</span>
                  <span className="mt-1 block text-[11px] font-medium text-white/75">{item.name === "all" ? `${stats.products} produits` : `${item.count} produits`}</span>
                </span>
              </button>;
            })}
          </div>
        )}

        <div className="marketplace-product-grid mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5">
          {catalogueProducts.map((product) => <MarketplaceProductCard key={product.id} product={product} />)}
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

      {promotionalProducts.length > 0 && <section className="border-y border-[#e9ded2] bg-[#f5f0eb] text-[#292126]">
        <div className="mx-auto max-w-7xl px-4 py-11 sm:px-6 sm:py-14">
          <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#8b5b46]">Offres publiées par les vendeurs</p><h2 className="mt-2 font-display text-2xl font-medium tracking-tight sm:text-3xl">Prix remisés, pour de vrai.</h2><p className="mt-2 text-sm text-[#665b60]">Uniquement les réductions calculées à partir des prix réellement enregistrés.</p></div><span className="text-xs font-semibold text-[#8b5b46]">{promotionalProducts.length} offre(s)</span></div>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">{promotionalProducts.map((product: any) => <MarketplaceProductCard key={product.id} product={product} />)}</div>
        </div>
      </section>}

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
    </main>
    </MarketplacePublicLayout>
    </MarketplaceFavouritesProvider>
  );
}

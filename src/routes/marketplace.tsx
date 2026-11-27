import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { BadgeCheck, Search, ShoppingBag, Store, Truck, ShieldCheck, Heart, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getMarketplaceCatalog } from "@/lib/marketplace.functions";
import { MarketplaceAddToCart } from "@/components/marketplace/AddToCartButton";
import { MarketplaceHeader, MarketplaceFooter } from "@/components/marketplace/MarketplaceChrome";

export const Route = createFileRoute("/marketplace")({
  validateSearch: (search: Record<string, unknown>) => ({ q: typeof search.q === "string" ? search.q : "" }),
  loaderDeps: ({ search }) => ({ q: search.q }),
  loader: ({ deps }) => getMarketplaceCatalog({ data: { search: deps.q, category: "" } }),
  head: () => ({
    meta: [
      { title: "ElooGo Marketplace — Achetez auprès des meilleures boutiques" },
      { name: "description", content: "Découvrez des produits proposés par les entreprises et vendeurs de l'écosystème ElooGo." },
      { property: "og:title", content: "ElooGo Marketplace" },
      { property: "og:description", content: "Toutes vos boutiques, un seul marché." },
    ],
  }),
  component: MarketplacePage,
});

const money = (amount: number | null, currency: string) => amount == null
  ? "Prix sur demande"
  : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(amount) + " " + currency;

function ProductLink({ product, children, className }: { product: any; children: React.ReactNode; className?: string }) {
  return product.sourceType === "external"
    ? <Link to="/marketplace/p/$productId" params={{ productId: product.id }} className={className}>{children}</Link>
    : <Link to="/s/$slug/produit/$productId" params={{ slug: product.tenantSlug, productId: product.id }} className={className}>{children}</Link>;
}

function MarketplacePage() {
  const initial = Route.useLoaderData();
  const routeSearch = Route.useSearch();
  const [query, setQuery] = useState(routeSearch.q);
  const [category, setCategory] = useState("all");
  const [products, setProducts] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [sort, setSort] = useState("relevance");
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(initial.length >= 60);
  const categories = useMemo(() => [...new Set(products.map((p) => p.category).filter(Boolean))].slice(0, 12), [products]);
  const visible = products.filter((p) => {
    const q = query.trim().toLocaleLowerCase("fr");
    return (!q || [p.title, p.tenantName, p.description, p.category].join(" ").toLocaleLowerCase("fr").includes(q))
      && (category === "all" || p.category.toLocaleLowerCase("fr") === category.toLocaleLowerCase("fr"));
  });
  const sortedVisible = [...visible].sort((a, b) => sort === "price-asc" ? Number(a.amount ?? Infinity) - Number(b.amount ?? Infinity) : sort === "price-desc" ? Number(b.amount ?? -Infinity) - Number(a.amount ?? -Infinity) : sort === "name" ? String(a.title).localeCompare(String(b.title), "fr") : 0);
  async function refresh() {
    setLoading(true);
    try {
      const result = await getMarketplaceCatalog({ data: { search: query, category: category === "all" ? "" : category } });
      setProducts(result);
      setHasMore(result.length >= 60);
    } catch {
      // Keep the last successful catalogue visible when a refresh fails.
    } finally { setLoading(false); }
  }
  async function loadMore() {
    setLoadingMore(true);
    try {
      const result = await getMarketplaceCatalog({ data: { search: query, category: category === "all" ? "" : category, offset: products.length } });
      setProducts((current) => [...current, ...result]);
      setHasMore(result.length >= 60);
    } catch {
      // Keep the current catalogue intact if the next page cannot be loaded.
    } finally { setLoadingMore(false); }
  }
  return (
    <main className="marketplace-shell marketplace-home min-h-screen bg-background text-foreground">
      <MarketplaceHeader query={query} />
      <section className="relative overflow-hidden border-b">
        <div className="pointer-events-none absolute inset-0 bg-aurora opacity-60" />
        <div className="bg-grid absolute inset-0 opacity-40" />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1.1fr_.9fr] lg:items-center">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border bg-background/80 px-3 py-1.5 text-xs font-medium text-muted-foreground"><span className="h-2 w-2 rounded-full bg-success" /> Le marché des entreprises ElooGo</span>
            <h1 className="mt-6 max-w-2xl text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">Tout ce que vous cherchez. <span className="text-gradient">Au même endroit.</span></h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg">Explorez les produits des boutiques et entreprises de notre réseau. Découvrez, comparez et contactez directement les vendeurs.</p>
            <div className="marketplace-hero-actions mt-8 flex flex-wrap gap-3"><Button asChild className="h-12 rounded-full px-6"><Link to="/marketplace#catalogue">Explorer les produits</Link></Button><Button asChild variant="outline" className="h-12 rounded-full px-6"><Link to="/marketplace/vendre">Ouvrir ma boutique</Link></Button></div>
            <div className="mt-5 flex flex-wrap gap-4 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-primary" /> Boutiques du réseau ElooGo</span><span className="inline-flex items-center gap-1.5"><Truck className="h-4 w-4 text-primary" /> Livraison selon vendeur</span></div>
          </div>
          <div className="relative mx-auto w-full max-w-lg">
            <div className="absolute -inset-5 rounded-[2rem] bg-primary/10 blur-2xl" />
            <div className="relative grid grid-cols-2 gap-3">
              {products.slice(0, 4).map((p, i) => <ProductLink key={p.id} product={p} className={`group overflow-hidden rounded-2xl border bg-card shadow-soft transition hover:-translate-y-1 ${i === 1 ? "mt-7" : ""}`}>
                <div className="aspect-[4/3] overflow-hidden bg-muted">{p.image.startsWith("https://") ? <img src={p.image} alt={p.title} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" /> : <div className="grid h-full place-items-center bg-gradient-to-br from-primary/15 via-muted to-accent/20"><ShoppingBag className="h-9 w-9 text-primary/60" /></div>}</div>
                <div className="p-3"><p className="line-clamp-1 text-sm font-semibold">{p.title}</p><p className="mt-1 text-xs text-muted-foreground">{p.tenantName}</p></div>
              </ProductLink>)}
              {products.length === 0 && <div className="col-span-2 rounded-2xl border bg-card p-8 text-center"><Store className="mx-auto h-8 w-8 text-primary" /><p className="mt-3 font-medium">Vos prochaines découvertes commencent ici</p></div>}
            </div>
          </div>
        </div>
      </section>
      <section id="catalogue" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-medium text-primary">Sélection ElooGo</p><h2 className="mt-2 text-3xl font-semibold tracking-tight">À découvrir</h2><p className="mt-2 text-sm text-muted-foreground">{visible.length} produit(s) affiché(s)</p></div><label className="inline-flex items-center gap-2 text-sm text-muted-foreground"><SlidersHorizontal className="h-4 w-4" /><span className="sr-only">Trier les produits</span><select aria-label="Trier les produits" value={sort} onChange={(event) => setSort(event.target.value)} className="h-10 rounded-full border bg-card px-3 text-sm text-foreground"><option value="relevance">Pertinence</option><option value="price-asc">Prix croissant</option><option value="price-desc">Prix décroissant</option><option value="name">Nom A à Z</option></select></label></div>
        {categories.length > 0 && <div className="mt-6 flex gap-2 overflow-x-auto pb-2">{["all", ...categories].map((item) => <button key={item} onClick={() => { setCategory(item); setLoading(true); void getMarketplaceCatalog({ data: { search: query, category: item === "all" ? "" : item, offset: 0 } }).then((result) => { setProducts(result); setHasMore(result.length >= 60); }).finally(() => setLoading(false)); }} className={`shrink-0 rounded-full border px-4 py-2 text-sm transition ${category === item ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-foreground"}`}>{item === "all" ? "Tout voir" : item}</button>)}</div>}
        <div className="marketplace-product-grid mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5">
          {sortedVisible.map((p) => <article key={p.id} className="group min-w-0 overflow-hidden rounded-2xl border bg-card transition hover:-translate-y-0.5 hover:shadow-soft">
            <ProductLink product={p} className="block">
              <div className="relative aspect-square overflow-hidden bg-muted">{p.image.startsWith("https://") ? <img src={p.image} alt={p.title} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" /> : <div className="grid h-full place-items-center bg-gradient-to-br from-primary/10 via-muted to-accent/15"><ShoppingBag className="h-10 w-10 text-primary/50" /></div>}{p.category && <span className="absolute left-2 top-2 max-w-[80%] truncate rounded-full bg-background/90 px-2.5 py-1 text-[10px] font-medium">{p.category}</span>}</div>
              <div className="p-3 sm:p-4"><h3 className="line-clamp-2 min-h-10 text-sm font-medium">{p.title}</h3><p className="mt-2 text-base font-semibold text-primary">{money(p.amount, p.currency)}</p><p className="mt-2 flex items-center gap-1 truncate text-xs text-muted-foreground"><Store className="h-3 w-3 shrink-0" />{p.tenantName}</p></div>
            </ProductLink>
            <div className="border-t px-3 py-2.5"><div className="mb-2 flex items-center justify-between"><span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground"><BadgeCheck className="h-3.5 w-3.5 text-primary" /> Vendeur vérifié</span>{p.sourceType === "eloogo" ? <Link to="/s/$slug" params={{ slug: p.tenantSlug }} className="text-xs font-medium text-primary hover:underline">Boutique</Link> : <Link to="/marketplace/boutique/$slug" params={{slug:p.tenantSlug}} className="text-xs font-medium text-primary hover:underline">Boutique partenaire</Link>}</div><MarketplaceAddToCart productId={p.id} compact /></div>
          </article>)}
        </div>
        {hasMore && visible.length > 0 && <div className="mt-8 text-center"><Button variant="outline" disabled={loadingMore} onClick={() => void loadMore()} className="rounded-full px-8">{loadingMore ? "Chargement…" : "Afficher plus de produits"}</Button></div>}
        {visible.length === 0 && <div className="mt-8 rounded-2xl border border-dashed p-10 text-center"><Search className="mx-auto h-8 w-8 text-muted-foreground" /><h3 className="mt-3 font-semibold">Aucun produit trouvé</h3><p className="mt-1 text-sm text-muted-foreground">Essayez un autre terme ou une autre catégorie.</p><Button variant="outline" className="mt-4 rounded-full" onClick={() => { setQuery(""); setCategory("all"); void getMarketplaceCatalog({ data: { search: "", category: "" } }).then((result) => { setProducts(result); setHasMore(result.length >= 60); }); }}>Réinitialiser</Button></div>}
      </section>
      <section id="avantages" className="border-t bg-muted/30"><div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-3 md:py-16">
        {[{icon:ShieldCheck,title:"Un réseau de boutiques",text:"Découvrez les entreprises qui développent leur activité avec ElooGo."},{icon:Truck,title:"Des options de livraison",text:"Les modalités et délais sont précisés par chaque vendeur."},{icon:Heart,title:"Une expérience simple",text:"Recherchez, découvrez et accédez directement aux boutiques."}].map((item) => <div key={item.title}><item.icon className="h-6 w-6 text-primary" /><h3 className="mt-4 font-semibold">{item.title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{item.text}</p></div>)}
      </div></section>
      <MarketplaceFooter />
    </main>
  );
}

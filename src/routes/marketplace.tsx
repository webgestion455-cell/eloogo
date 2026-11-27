import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowRight, BadgeCheck, Search, ShoppingBag, Store, Truck, ShieldCheck, Heart, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getMarketplaceCatalog } from "@/lib/marketplace.functions";
import { MarketplaceAddToCart } from "@/components/marketplace/AddToCartButton";

export const Route = createFileRoute("/marketplace")({
  loader: () => getMarketplaceCatalog({ data: { search: "", category: "" } }),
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
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [products, setProducts] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(initial.length >= 60);
  const categories = useMemo(() => [...new Set(products.map((p) => p.category).filter(Boolean))].slice(0, 12), [products]);
  const visible = products.filter((p) => {
    const q = query.trim().toLocaleLowerCase("fr");
    return (!q || [p.title, p.tenantName, p.description, p.category].join(" ").toLocaleLowerCase("fr").includes(q))
      && (category === "all" || p.category.toLocaleLowerCase("fr") === category.toLocaleLowerCase("fr"));
  });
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
      <header className="marketplace-header sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
        <div className="marketplace-header-inner mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="marketplace-brand flex items-center gap-2 text-xl font-bold tracking-tight"><span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-primary-foreground"><ShoppingBag className="h-5 w-5" /></span><span>ElooGo<span className="text-primary"> Marketplace</span></span></Link>
          <nav className="marketplace-desktop-nav hidden items-center gap-6 text-sm text-muted-foreground md:flex"><a href="#catalogue" className="hover:text-foreground">Découvrir</a><a href="#avantages" className="hover:text-foreground">Pourquoi ElooGo</a></nav>
          <div className="marketplace-header-actions flex items-center gap-2"><Button asChild variant="ghost" size="sm"><Link to="/marketplace/vendeur">Espace vendeur</Link></Button><Button asChild variant="outline" size="sm" className="rounded-full"><Link to="/marketplace/panier">Panier</Link></Button><Button asChild size="sm" className="rounded-full"><Link to="/auth">Connexion</Link></Button></div>
        </div>
      </header>
      <section className="relative overflow-hidden border-b">
        <div className="pointer-events-none absolute inset-0 bg-aurora opacity-60" />
        <div className="bg-grid absolute inset-0 opacity-40" />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1.1fr_.9fr] lg:items-center">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border bg-background/80 px-3 py-1.5 text-xs font-medium text-muted-foreground"><span className="h-2 w-2 rounded-full bg-success" /> Le marché des entreprises ElooGo</span>
            <h1 className="mt-6 max-w-2xl text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">Tout ce que vous cherchez. <span className="text-gradient">Au même endroit.</span></h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg">Explorez les produits des boutiques et entreprises de notre réseau. Découvrez, comparez et contactez directement les vendeurs.</p>
            <form className="marketplace-search mt-8 flex max-w-xl gap-2" onSubmit={(event) => { event.preventDefault(); void refresh(); }}>
              <div className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Que recherchez-vous aujourd'hui ?" className="h-12 rounded-full bg-background pl-11" /></div>
              <Button type="submit" disabled={loading} className="h-12 rounded-full px-6">{loading ? "Recherche…" : "Rechercher"}</Button>
            </form>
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
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-medium text-primary">Sélection ElooGo</p><h2 className="mt-2 text-3xl font-semibold tracking-tight">À découvrir</h2><p className="mt-2 text-sm text-muted-foreground">{visible.length} produit(s) affiché(s)</p></div><span className="inline-flex items-center gap-2 text-sm text-muted-foreground"><SlidersHorizontal className="h-4 w-4" /> Catalogue public</span></div>
        {categories.length > 0 && <div className="mt-6 flex gap-2 overflow-x-auto pb-2">{["all", ...categories].map((item) => <button key={item} onClick={() => { setCategory(item); setLoading(true); void getMarketplaceCatalog({ data: { search: query, category: item === "all" ? "" : item, offset: 0 } }).then((result) => { setProducts(result); setHasMore(result.length >= 60); }).finally(() => setLoading(false)); }} className={`shrink-0 rounded-full border px-4 py-2 text-sm transition ${category === item ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-foreground"}`}>{item === "all" ? "Tout voir" : item}</button>)}</div>}
        <div className="marketplace-product-grid mt-7 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5">
          {visible.map((p) => <article key={p.id} className="group min-w-0 overflow-hidden rounded-2xl border bg-card transition hover:-translate-y-0.5 hover:shadow-soft">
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
      <nav className="marketplace-mobile-nav" aria-label="Navigation Marketplace"><Link to="/marketplace" aria-current="page"><ShoppingBag className="h-5 w-5" /><span>Découvrir</span></Link><Link to="/marketplace/panier"><ShoppingBag className="h-5 w-5" /><span>Panier</span></Link><Link to="/marketplace/vendeur"><Store className="h-5 w-5" /><span>Vendeur</span></Link></nav><footer className="border-t"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-7 text-sm text-muted-foreground sm:px-6"><Link to="/" className="font-semibold text-foreground">ElooGo</Link><span>© {new Date().getFullYear()} ElooGo · Le commerce connecté</span><Link to="/marketplace/vendre" className="inline-flex items-center gap-1 text-primary">Ouvrir ma boutique <ArrowRight className="h-4 w-4" /></Link></div></footer>
    </main>
  );
}

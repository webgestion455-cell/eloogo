import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowLeft, BadgeCheck, MapPin, Package, ShoppingBag, Store, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MarketplaceAddToCart } from "@/components/marketplace/AddToCartButton";
import { MarketplaceHeader, MarketplaceFooter } from "@/components/marketplace/MarketplaceChrome";
import { MarketplaceFavouriteButton, MarketplaceFavouritesProvider } from "@/components/marketplace/MarketplaceFavourites";
import { getMarketplaceStorefront } from "@/lib/marketplace.functions";

export const Route = createFileRoute("/marketplace/boutique/$slug")({
  loader: ({ params }) => getMarketplaceStorefront({ data: { slug: params.slug } }),
  head: ({ loaderData, params }) => loaderData?.seller ? ({
    meta: [
      { title: loaderData.seller.storeName + " — Boutique ElooGo Marketplace" },
      { name: "description", content: loaderData.seller.description.slice(0, 160) || "Découvrez les produits de " + loaderData.seller.storeName + " sur ElooGo Marketplace." },
      { property: "og:title", content: loaderData.seller.storeName + " — ElooGo Marketplace" },
      { property: "og:description", content: loaderData.seller.description.slice(0, 200) },
      ...(loaderData.seller.bannerUrl ? [{ property: "og:image", content: loaderData.seller.bannerUrl }] : []),
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/marketplace/boutique/" + encodeURIComponent(params.slug) }],
  }) : ({ meta: [{ title: "Boutique introuvable — ElooGo Marketplace" }, { name: "robots", content: "noindex" }] }),
  component: MarketplaceStorePage,
});

function MarketplaceStorePage() {
  const data = Route.useLoaderData();
  const [category, setCategory] = useState("all");
  const seller = data?.seller;
  const products = data?.products ?? [];
  const categories = useMemo(() => [...new Set(products.map((product) => product.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [products]);
  const visibleProducts = category === "all" ? products : products.filter((product) => product.category === category);

  return (
    <MarketplaceFavouritesProvider>
    <main className="marketplace-shell min-h-screen bg-background text-foreground">
      <MarketplaceHeader />
      <div className="mx-auto w-full max-w-7xl px-4 py-7 sm:px-6 sm:py-10">
        <Link to="/marketplace" className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground transition hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Marketplace
        </Link>
        {!seller ? (
          <section className="mx-auto my-16 max-w-xl rounded-3xl border bg-card px-6 py-14 text-center shadow-soft">
            <Store className="mx-auto h-11 w-11 text-muted-foreground" />
            <h1 className="mt-5 text-2xl font-semibold">Boutique introuvable</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">Cette boutique n’est plus disponible ou son catalogue public est temporairement inaccessible.</p>
            <Button asChild className="mt-6 rounded-full"><Link to="/marketplace">Découvrir les boutiques</Link></Button>
          </section>
        ) : (
          <>
            <section className="mt-5 overflow-hidden rounded-[1.6rem] border bg-card shadow-soft">
              {seller.bannerUrl ? (
                <div className="relative h-36 overflow-hidden bg-muted sm:h-52 lg:h-64">
                  <img src={seller.bannerUrl} alt={"Bannière de " + seller.storeName} className="h-full w-full object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/35 to-transparent" />
                </div>
              ) : (
                <div className="h-24 bg-muted sm:h-32" />
              )}
              <div className="flex flex-wrap items-center gap-4 px-5 pb-6 pt-0 sm:px-8">
                <div className="-mt-9 grid h-[4.5rem] w-[4.5rem] shrink-0 place-items-center overflow-hidden rounded-2xl border-4 border-card bg-background text-primary shadow-soft sm:-mt-11 sm:h-24 sm:w-24">
                  {seller.logoUrl ? <img src={seller.logoUrl} alt={"Logo de " + seller.storeName} className="h-full w-full object-cover" /> : <Store className="h-8 w-8" />}
                </div>
                <div className="min-w-0 flex-1 pt-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{seller.storeName}</h1>
                    {seller.verifiedAt && <span className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/8 px-2.5 py-1 text-xs font-semibold text-primary"><BadgeCheck className="h-3.5 w-3.5" /> Vendeur vérifié</span>}
                  </div>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground sm:text-sm">
                    <span>{seller.sellerType === "eloogo" ? "Entreprise du réseau ElooGo" : "Vendeur indépendant"}</span>
                    {(seller.city || seller.country) && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {[seller.city, seller.country].filter(Boolean).join(", ")}</span>}
                  </p>
                </div>
                <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                  {seller.sellerType === "eloogo" && <Button asChild variant="outline" className="min-h-10 flex-1 rounded-full sm:flex-none"><Link to="/s/$slug" params={{ slug: seller.storeSlug }}>Site officiel</Link></Button>}
                  {seller.contactPhone && <Button asChild variant="outline" className="min-h-10 flex-1 rounded-full sm:flex-none"><a href={"tel:" + seller.contactPhone}>Contacter la boutique</a></Button>}
                </div>
              </div>
              {seller.description && <p className="max-w-4xl px-5 pb-6 text-sm leading-7 text-muted-foreground sm:px-8">{seller.description}</p>}
            </section>

            <section className="mt-10 sm:mt-12">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[.16em] text-primary">La sélection de la boutique</p>
                  <h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Catalogue produits</h2>
                  <p className="mt-1.5 text-sm text-muted-foreground">{products.length} produit{products.length > 1 ? "s" : ""} publié{products.length > 1 ? "s" : ""}</p>
                </div>
                <div className="inline-flex items-center gap-2 text-xs text-muted-foreground"><Truck className="h-4 w-4" /> Livraison selon les conditions du vendeur</div>
              </div>

              {categories.length > 0 && (
                <div className="mt-5 flex gap-2 overflow-x-auto pb-2" aria-label="Filtrer les produits par catégorie">
                  {["all", ...categories].map((item) => (
                    <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)} className={"min-h-10 shrink-0 rounded-full border px-4 text-sm font-medium transition " + (category === item ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground")}>
                      {item === "all" ? "Tout le catalogue" : item}
                    </button>
                  ))}
                </div>
              )}

              {visibleProducts.length ? (
                <div className="marketplace-product-grid mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5">
                  {visibleProducts.map((product) => {
                    const productLink = product.sourceType === "external"
                      ? <Link to="/marketplace/p/$productId" params={{ productId: product.id }} className="block">
                          <div className="aspect-square overflow-hidden bg-muted">{product.image ? <img src={product.image} alt={product.title} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" /> : <div className="grid h-full place-items-center"><Package className="h-9 w-9 text-muted-foreground/50" /></div>}</div>
                          <div className="p-3 sm:p-4"><h3 className="line-clamp-2 min-h-10 text-sm font-medium">{product.title}</h3><p className="mt-2 text-base font-semibold text-primary">{product.price == null ? "Prix sur demande" : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(product.price) + " " + product.currency}</p><p className="mt-2 text-xs text-muted-foreground">{product.available ? "Disponible" : "Indisponible"}</p></div>
                        </Link>
                      : <Link to="/s/$slug/produit/$productId" params={{ slug: seller.storeSlug, productId: product.id }} className="block">
                          <div className="aspect-square overflow-hidden bg-muted">{product.image ? <img src={product.image} alt={product.title} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" /> : <div className="grid h-full place-items-center"><Package className="h-9 w-9 text-muted-foreground/50" /></div>}</div>
                          <div className="p-3 sm:p-4"><h3 className="line-clamp-2 min-h-10 text-sm font-medium">{product.title}</h3><p className="mt-2 text-base font-semibold text-primary">{product.price == null ? "Prix sur demande" : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(product.price) + " " + product.currency}</p><p className="mt-2 text-xs text-muted-foreground">{product.available ? "Disponible" : "Indisponible"}</p></div>
                        </Link>;
                    return (
                      <article key={product.id} className="group relative min-w-0 overflow-hidden rounded-2xl border bg-card shadow-soft">
                        {productLink}
                        <MarketplaceFavouriteButton productId={product.id} tenantId={product.sourceType === "eloogo" ? product.tenantId : null} sellerId={product.sourceType === "external" ? product.sellerId : null} />
                        <div className="border-t p-3">
                          {product.category && <p className="mb-2 truncate text-[11px] text-muted-foreground">{product.category}</p>}
                          <MarketplaceAddToCart productId={product.id} compact disabled={!product.available || product.price == null} cartItem={{ product_id: product.id, tenant_id: product.tenantId, seller_id: product.sellerId, title: product.title, price: Number(product.price ?? 0), currency: product.currency, image: product.image, seller_name: seller.storeName, seller_slug: seller.storeSlug, source_type: product.sourceType, shipping_fee: 0, available_quantity: product.quantity, available: product.available }} />
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-6 rounded-3xl border border-dashed bg-card px-6 py-14 text-center">
                  <ShoppingBag className="mx-auto h-10 w-10 text-muted-foreground/60" />
                  <h3 className="mt-4 text-lg font-semibold">Aucun produit dans cette sélection</h3>
                  <p className="mt-2 text-sm text-muted-foreground">Cette boutique publiera prochainement de nouveaux produits.</p>
                  {category !== "all" && <Button variant="outline" className="mt-5 rounded-full" onClick={() => setCategory("all")}>Voir tout le catalogue</Button>}
                </div>
              )}
            </section>
          </>
        )}
      </div>
      <MarketplaceFooter />
    </main>
    </MarketplaceFavouritesProvider>
  );
}

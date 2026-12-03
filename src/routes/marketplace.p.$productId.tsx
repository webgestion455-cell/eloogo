import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BadgeCheck, ChevronLeft, ChevronRight, MapPin, Package, ShieldCheck, ShoppingBag, Star, Store, Truck, X, ZoomIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MarketplaceAddToCart } from "@/components/marketplace/AddToCartButton";
import { MarketplacePublicLayout } from "@/components/marketplace/MarketplaceLayouts";
import { MarketplaceProductCard } from "@/components/marketplace/MarketplaceProductCard";
import { MarketplaceFavouriteButton, MarketplaceFavouritesProvider } from "@/components/marketplace/MarketplaceFavourites";
import { getMarketplaceCatalog, getMarketplaceProductDetails, getMarketplaceProductReviews } from "@/lib/marketplace.functions";

export const Route = createFileRoute("/marketplace/p/$productId")({
  loader: ({ params }) => getMarketplaceProductDetails({ data: { productId: params.productId } }),
  head: ({ loaderData, params }) => loaderData ? ({
    meta: [
      { title: loaderData.title + " — " + loaderData.seller.storeName + " | ElooGo Marketplace" },
      { name: "description", content: loaderData.description.slice(0, 160) || "Découvrez " + loaderData.title + " sur ElooGo Marketplace." },
      { property: "og:title", content: loaderData.title + " | ElooGo Marketplace" },
      { property: "og:description", content: loaderData.description.slice(0, 200) },
      { property: "og:type", content: "product" },
      ...(loaderData.images[0] ? [{ property: "og:image", content: loaderData.images[0] }] : []),
    ],
    links: [{ rel: "canonical", href: "https://eloogo.app/marketplace/p/" + encodeURIComponent(params.productId) }],
  }) : ({ meta: [{ title: "Produit indisponible — ElooGo Marketplace" }, { name: "robots", content: "noindex" }] }),
  component: MarketplaceProductPage,
});

const money = (value: number, currency: string) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value) + " " + currency;

function MarketplaceProductPage() {
  const product = Route.useLoaderData();
  const [reviews, setReviews] = useState<any[]>([]);
  const [related, setRelated] = useState<any[]>([]);
  const [activeImage, setActiveImage] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [zoomOpen, setZoomOpen] = useState(false);

  useEffect(() => {
    if (!product) return;
    let live = true;
    void (async () => {
      const [publishedReviews, categoryCatalogue] = await Promise.all([
        getMarketplaceProductReviews({ data: { productId: product.id, limit: 12 } }).catch(() => []),
        product.category ? getMarketplaceCatalog({ data: { search: "", category: product.category } }).catch(() => []) : Promise.resolve([]),
      ]);
      let catalogue = categoryCatalogue ?? [];
      if (catalogue.filter((item: any) => item.id !== product.id).length < 3) {
        const discovery = await getMarketplaceCatalog({ data: { search: "" } }).catch(() => []);
        const seen = new Set([product.id, ...catalogue.map((item: any) => item.id)]);
        catalogue = [...catalogue, ...(discovery ?? []).filter((item: any) => !seen.has(item.id))];
      }
      if (!live) return;
      setReviews(publishedReviews ?? []);
      setRelated(catalogue.filter((item: any) => item.id !== product.id).slice(0, 5));
    })();
    return () => { live = false; };
  }, [product?.id, product?.category]);

  const images = useMemo(() => product?.images ?? [], [product?.images]);
  const averageRating = reviews.length ? reviews.reduce((sum, review) => sum + Number(review.rating), 0) / reviews.length : null;
  const discount = product?.compareAtPrice && product.price != null && Number(product.compareAtPrice) > Number(product.price)
    ? Math.round((1 - Number(product.price) / Number(product.compareAtPrice)) * 100)
    : null;
  const seller = product?.seller;
  const maxQuantity = product?.quantity == null ? 99 : Math.max(1, Number(product.quantity));
  const variantLabels = (Array.isArray(product?.variants) ? product.variants : []).map((variant: any) => {
    if (typeof variant === "string") return variant.trim();
    if (!variant || typeof variant !== "object") return "";
    const label = String(variant.name ?? variant.label ?? variant.type ?? "Option").trim();
    const values = Array.isArray(variant.options) ? variant.options : Array.isArray(variant.values) ? variant.values : [];
    const detail = values.map((value: unknown) => typeof value === "string" ? value : String((value as any)?.label ?? (value as any)?.name ?? "")).filter(Boolean).join(" · ");
    return [label, detail || String(variant.value ?? "")].filter(Boolean).join(" : ");
  }).filter(Boolean);

  if (!product) {
    return (
      <MarketplacePublicLayout>
      <main className="bg-background text-foreground">
        <section className="mx-auto my-16 max-w-xl rounded-3xl border bg-card px-6 py-14 text-center shadow-soft">
          <ShoppingBag className="mx-auto h-11 w-11 text-muted-foreground" />
          <h1 className="mt-4 text-2xl font-semibold">Produit indisponible</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">Ce produit n’est plus publié ou sa boutique n’est plus accessible.</p>
          <Button asChild className="mt-6 rounded-full"><Link to="/marketplace">Découvrir les produits</Link></Button>
        </section>
      </main>
      </MarketplacePublicLayout>
    );
  }

  return (
    <MarketplaceFavouritesProvider>
      <MarketplacePublicLayout>
      <main className="bg-background text-foreground">
        <div className="mx-auto w-full max-w-7xl px-4 py-7 sm:px-6 sm:py-10">
          <Link to="/marketplace" className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Retour au Marketplace</Link>

          <div className="mt-6 grid gap-8 lg:grid-cols-[1.05fr_.95fr] lg:gap-12">
            <section className="marketplace-product-gallery min-w-0">
              <div className="relative overflow-hidden rounded-[1.5rem] border bg-muted">
                <div className="aspect-square">
                  {images[activeImage] ? (
                    <button type="button" onClick={() => setZoomOpen(true)} aria-label="Agrandir l’image du produit" className="group relative h-full w-full cursor-zoom-in">
                      <img src={images[activeImage]} alt={product.title} className="h-full w-full object-contain" />
                      <span className="absolute bottom-3 right-3 grid h-10 w-10 place-items-center rounded-full border bg-card/95 text-foreground opacity-0 shadow-soft transition group-hover:opacity-100"><ZoomIn className="h-4 w-4" /></span>
                    </button>
                  ) : <div className="grid h-full place-items-center"><Package className="h-16 w-16 text-muted-foreground/40" /></div>}
                </div>
                {discount && <span className="absolute left-4 top-4 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground">−{discount}%</span>}
                <MarketplaceFavouriteButton productId={product.id} tenantId={product.sourceType === "eloogo" ? product.tenantId : null} sellerId={product.sourceType === "external" ? product.sellerId : null} />
                {images.length > 1 && <>
                  <button type="button" aria-label="Image précédente" onClick={() => setActiveImage((activeImage + images.length - 1) % images.length)} className="absolute left-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full border bg-card/95 shadow-soft"><ChevronLeft className="h-5 w-5" /></button>
                  <button type="button" aria-label="Image suivante" onClick={() => setActiveImage((activeImage + 1) % images.length)} className="absolute right-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full border bg-card/95 shadow-soft"><ChevronRight className="h-5 w-5" /></button>
                </>}
              </div>
              {images.length > 1 && <div className="marketplace-product-thumbnails mt-3 flex gap-2 overflow-x-auto pb-1">{images.map((image: string, index: number) => <button key={image} type="button" aria-label={"Afficher l’image " + (index + 1)} aria-pressed={activeImage === index} onClick={() => setActiveImage(index)} className={"h-20 w-20 shrink-0 overflow-hidden rounded-xl border-2 bg-muted " + (activeImage === index ? "border-primary" : "border-border")}><img src={image} alt="" loading="lazy" className="h-full w-full object-cover" /></button>)}</div>}
              <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted-foreground">
                {product.category && <span className="rounded-full border px-3 py-1.5">{product.category}</span>}
                {product.sku && <span className="rounded-full border px-3 py-1.5">Réf. {product.sku}</span>}
                {product.weightGrams && <span className="rounded-full border px-3 py-1.5">{(Number(product.weightGrams) / 1000).toLocaleString("fr-FR")} kg</span>}
              </div>
            </section>

            <section className="marketplace-product-information flex min-w-0 flex-col">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[.14em] text-muted-foreground">
                <span>{product.category || "Produit"}</span><span className="text-border">/</span><span className="normal-case tracking-normal">{seller.storeName}</span>
              </div>
              <h1 className="mt-4 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{product.title}</h1>
              {averageRating !== null && <div className="mt-3 flex items-center gap-2 text-sm"><span className="inline-flex items-center gap-1 text-amber-600"><Star className="h-4 w-4" fill="currentColor" />{averageRating.toFixed(1)}</span><span className="text-muted-foreground">{reviews.length} avis vérifiés</span></div>}
              <div className="mt-5 flex flex-wrap items-baseline gap-3">
                <span className="text-3xl font-semibold tracking-tight text-primary">{product.price == null ? "Prix sur demande" : money(Number(product.price), product.currency)}</span>
                {discount && <><span className="text-base text-muted-foreground line-through">{money(Number(product.compareAtPrice), product.currency)}</span><span className="text-xs font-semibold text-primary">Économie de {discount}%</span></>}
              </div>
              <p className={"mt-4 inline-flex items-center gap-2 text-sm font-medium " + (product.available ? "text-emerald-700 dark:text-emerald-400" : "text-destructive")}>
                <span className={"h-2 w-2 rounded-full " + (product.available ? "bg-emerald-600" : "bg-destructive")} />
                {product.available ? product.quantity == null ? "Disponibilité confirmée par la boutique" : product.quantity + " unité(s) disponible(s)" : "Rupture de stock"}
              </p>
              {product.description && <p className="mt-5 whitespace-pre-line text-sm leading-7 text-muted-foreground">{product.description}</p>}
              {variantLabels.length > 0 && <section className="mt-5 rounded-2xl border bg-card p-4 sm:p-5">
                <h2 className="text-sm font-semibold">Variantes et déclinaisons</h2>
                <div className="mt-3 flex flex-wrap gap-2">{variantLabels.map((variant: string, index: number) => <span key={index} className="rounded-full border bg-muted/40 px-3 py-2 text-xs font-medium">{variant}</span>)}</div>
              </section>}
              {(product.brand || product.unit || product.warranty || product.barcode || product.shippingNote || product.returnPolicy) && <section className="mt-6 rounded-2xl border bg-card p-4 sm:p-5">
                {(product.brand || product.unit || product.warranty || product.barcode) && <><h2 className="text-sm font-semibold">Caractéristiques</h2><dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-2">{product.brand && <div><dt className="text-xs text-muted-foreground">Marque</dt><dd className="mt-0.5 font-medium">{product.brand}</dd></div>}{product.unit && <div><dt className="text-xs text-muted-foreground">Unité</dt><dd className="mt-0.5 font-medium">{product.unit}</dd></div>}{product.warranty && <div><dt className="text-xs text-muted-foreground">Garantie</dt><dd className="mt-0.5 font-medium">{product.warranty}</dd></div>}{product.barcode && <div><dt className="text-xs text-muted-foreground">Code-barres</dt><dd className="mt-0.5 break-all font-medium">{product.barcode}</dd></div>}</dl></>}
                {product.shippingNote && <div className="mt-4 border-t pt-4"><h3 className="text-sm font-semibold">Livraison</h3><p className="mt-1 text-sm leading-6 text-muted-foreground">{product.shippingNote}</p></div>}
                {product.returnPolicy && <div className="mt-4 border-t pt-4"><h3 className="text-sm font-semibold">Retours et échanges</h3><p className="mt-1 text-sm leading-6 text-muted-foreground">{product.returnPolicy}</p></div>}
              </section>}

              <div className="marketplace-purchase-panel mt-7 rounded-2xl border bg-card p-4 shadow-soft sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm font-medium">Quantité</span>
                  <div className="inline-flex h-11 items-center overflow-hidden rounded-full border">
                    <button type="button" aria-label="Diminuer la quantité" disabled={quantity <= 1} onClick={() => setQuantity((value) => Math.max(1, value - 1))} className="grid h-11 w-11 place-items-center text-lg disabled:opacity-40">−</button>
                    <span className="min-w-10 text-center text-sm font-semibold tabular-nums">{quantity}</span>
                    <button type="button" aria-label="Augmenter la quantité" disabled={!product.available || quantity >= maxQuantity} onClick={() => setQuantity((value) => Math.min(maxQuantity, value + 1))} className="grid h-11 w-11 place-items-center text-lg disabled:opacity-40">+</button>
                  </div>
                </div>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  <MarketplaceAddToCart
                    productId={product.id}
                    quantity={quantity}
                    buyNow
                    disabled={!product.available || product.price == null}
                    cartItem={{
                      product_id: product.id,
                      tenant_id: product.sourceType === "eloogo" ? product.tenantId : null,
                      seller_id: product.sourceType === "external" ? product.sellerId : null,
                      title: product.title, price: Number(product.price ?? 0), currency: product.currency,
                      image: images[0] ?? "", seller_name: seller.storeName, seller_slug: seller.storeSlug,
                      source_type: product.sourceType, shipping_fee: Number(seller.shippingFee ?? 0),
                      available_quantity: product.quantity, available: product.available,
                    }}
                  />
                  <Button asChild variant="outline" className="h-11 rounded-full"><Link to="/marketplace/panier">Voir mon panier</Link></Button>
                </div>
                <div className="mt-4 grid gap-2 border-t pt-4 text-xs text-muted-foreground sm:grid-cols-2">
                  <span className="inline-flex items-center gap-2"><Truck className="h-4 w-4 text-primary" /> Livraison : {Number(seller.shippingFee ?? 0) > 0 ? money(Number(seller.shippingFee), product.currency) : "à confirmer par le vendeur"}</span>
                  <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-primary" /> Paiement à la livraison</span>
                </div>
              </div>

              <div className="marketplace-seller-panel mt-5 rounded-2xl border bg-card p-5">
                <div className="flex items-center gap-3">
                  <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl border bg-muted">{seller.logoUrl ? <img src={seller.logoUrl} alt="" className="h-full w-full object-cover" /> : <Store className="h-5 w-5 text-primary" />}</div>
                  <div className="min-w-0 flex-1">
                    <Link to="/marketplace/boutique/$slug" params={{ slug: seller.storeSlug }} className="font-semibold hover:text-primary">{seller.storeName}</Link>
                    <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" />{[seller.city, seller.country].filter(Boolean).join(", ")}</p>
                  </div>
                  {seller.verifiedAt && <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary"><BadgeCheck className="h-3.5 w-3.5" /> Vérifié</span>}
                </div>
                {seller.description && <p className="mt-4 text-sm leading-6 text-muted-foreground">{seller.description}</p>}
                {seller.contactPhone && <a href={"tel:" + seller.contactPhone} className="mt-4 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-primary">Contacter le vendeur</a>}
              </div>
            </section>
          </div>

          <section className="mt-12 border-t pt-9">
            <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-primary">Retours d’expérience</p><h2 className="mt-2 text-2xl font-semibold">Avis clients</h2></div>{averageRating !== null && <p className="text-sm text-muted-foreground">{averageRating.toFixed(1)}/5 · {reviews.length} avis</p>}</div>
            {reviews.length ? <div className="mt-5 grid gap-3 md:grid-cols-2">{reviews.map((review) => <article key={review.id} className="rounded-2xl border bg-card p-5"><div className="flex items-center justify-between gap-3"><div className="flex gap-0.5 text-amber-600">{Array.from({ length: 5 }, (_, index) => <Star key={index} className="h-4 w-4" fill={index < Number(review.rating) ? "currentColor" : "none"} />)}</div><span className="text-xs text-muted-foreground">{new Date(review.created_at).toLocaleDateString("fr-FR")}</span></div>{review.title && <h3 className="mt-3 font-semibold">{review.title}</h3>}{review.body && <p className="mt-2 text-sm leading-6 text-muted-foreground">{review.body}</p>}<p className="mt-4 text-[11px] font-semibold uppercase tracking-wide text-primary">Achat vérifié</p></article>)}</div> : <div className="mt-5 rounded-2xl border border-dashed bg-card px-6 py-9 text-center"><Star className="mx-auto h-7 w-7 text-muted-foreground/60" /><p className="mt-3 text-sm font-medium">Aucun avis publié pour ce produit.</p><p className="mt-1 text-xs text-muted-foreground">Les avis apparaîtront après un achat livré et vérifié.</p></div>}
          </section>

          {related.length > 0 && <section className="mt-12 border-t pt-9"><p className="text-xs font-semibold uppercase tracking-[.15em] text-primary">À explorer ensuite</p><h2 className="mt-2 text-2xl font-semibold">Produits similaires</h2><div className="mt-5 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-3">{related.map((item) => <div key={item.id} className="w-[82%] shrink-0 snap-start sm:w-[46%] lg:w-[31%]"><MarketplaceProductCard product={item} layout="horizontal" /></div>)}</div></section>}
        </div>
        {zoomOpen && images[activeImage] && <div role="dialog" aria-modal="true" aria-label="Aperçu agrandi du produit" className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4" onClick={() => setZoomOpen(false)}><button type="button" aria-label="Fermer l’aperçu" onClick={() => setZoomOpen(false)} className="absolute right-4 top-4 grid h-11 w-11 place-items-center rounded-full bg-white text-black"><X className="h-5 w-5" /></button><img src={images[activeImage]} alt={product.title} className="max-h-[90vh] max-w-full object-contain" /></div>}
      </main>
      </MarketplacePublicLayout>
    </MarketplaceFavouritesProvider>
  );
}

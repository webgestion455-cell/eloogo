import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BadgeCheck, ChevronLeft, ChevronRight, MapPin, Package, ShieldCheck, ShoppingBag, Star, Store, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MarketplaceAddToCart } from "@/components/marketplace/AddToCartButton";
import { MarketplaceHeader, MarketplaceFooter } from "@/components/marketplace/MarketplaceChrome";
import { MarketplaceFavouriteButton, MarketplaceFavouritesProvider } from "@/components/marketplace/MarketplaceFavourites";
import { getMarketplaceCatalog } from "@/lib/marketplace.functions";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/marketplace/p/$productId")({
  component: ExternalProductPage,
});

const money = (value: number, currency: string) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value) + " " + currency;

function RelatedProductLink({ item, children }: { item: any; children: React.ReactNode }) {
  return item.sourceType === "external"
    ? <Link to="/marketplace/p/$productId" params={{ productId: item.id }} className="block">{children}</Link>
    : <Link to="/s/$slug/produit/$productId" params={{ slug: item.tenantSlug, productId: item.id }} className="block">{children}</Link>;
}

function ExternalProductPage() {
  const { productId } = Route.useParams();
  const [product, setProduct] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [reviews, setReviews] = useState<any[]>([]);
  const [related, setRelated] = useState<any[]>([]);
  const [activeImage, setActiveImage] = useState(0);
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    let live = true;
    setLoading(true);
    void (async () => {
      const { data, error } = await (supabase as any)
        .from("marketplace_external_products")
        .select("id,title,description,category,price,compare_at_price,currency,image_urls,quantity,sku,weight_grams,created_at,marketplace_sellers!inner(id,store_name,store_slug,description,city,country,contact_phone,shipping_fee,logo_url,verified_at,status)")
        .eq("id", productId)
        .eq("status", "published")
        .eq("marketplace_sellers.status", "active")
        .maybeSingle();
      if (!live) return;
      setProduct(error ? null : data);
      setLoading(false);
      setActiveImage(0);
      setQuantity(1);
      if (!data) return;
      const [{ data: publishedReviews }, catalogue] = await Promise.all([
        (supabase as any).from("marketplace_reviews").select("id,rating,title,body,created_at").eq("product_id", productId).eq("status", "published").order("created_at", { ascending: false }).limit(12),
        data.category ? getMarketplaceCatalog({ data: { search: "", category: data.category } }).catch(() => []) : Promise.resolve([]),
      ]);
      if (!live) return;
      setReviews(publishedReviews ?? []);
      setRelated((catalogue ?? []).filter((item: any) => item.id !== productId).slice(0, 5));
    })();
    return () => { live = false; };
  }, [productId]);

  const seller = product?.marketplace_sellers;
  const images = useMemo(() => (Array.isArray(product?.image_urls) ? product.image_urls : []).filter((url: unknown): url is string => typeof url === "string" && url.startsWith("https://")), [product]);
  const averageRating = reviews.length ? reviews.reduce((sum, review) => sum + Number(review.rating), 0) / reviews.length : null;
  const discount = product?.compare_at_price && Number(product.compare_at_price) > Number(product.price)
    ? Math.round((1 - Number(product.price) / Number(product.compare_at_price)) * 100)
    : null;

  return (
    <MarketplaceFavouritesProvider>
    <main className="marketplace-shell min-h-screen bg-background text-foreground">
      <MarketplaceHeader />
      <div className="mx-auto w-full max-w-7xl px-4 py-7 sm:px-6 sm:py-10">
        <Link to="/marketplace" className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Retour au Marketplace</Link>
        {loading ? (
          <div className="mt-7 grid gap-8 lg:grid-cols-2"><div className="aspect-square animate-pulse rounded-3xl bg-muted" /><div className="space-y-4"><div className="h-5 w-1/3 animate-pulse rounded bg-muted" /><div className="h-10 w-4/5 animate-pulse rounded bg-muted" /><div className="h-8 w-1/3 animate-pulse rounded bg-muted" /><div className="h-32 animate-pulse rounded-2xl bg-muted" /></div></div>
        ) : !product ? (
          <section className="mx-auto my-16 max-w-xl rounded-3xl border bg-card px-6 py-14 text-center shadow-soft">
            <ShoppingBag className="mx-auto h-11 w-11 text-muted-foreground" />
            <h1 className="mt-4 text-2xl font-semibold">Produit indisponible</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">Ce produit n’est plus publié ou n’est plus disponible auprès du vendeur.</p>
            <Button asChild className="mt-6 rounded-full"><Link to="/marketplace">Découvrir les produits</Link></Button>
          </section>
        ) : (
          <>
            <div className="mt-6 grid gap-8 lg:grid-cols-[1.05fr_.95fr] lg:gap-12">
              <section className="min-w-0">
                <div className="relative overflow-hidden rounded-[1.5rem] border bg-muted">
                  <div className="aspect-square">
                    {images[activeImage] ? <img src={images[activeImage]} alt={product.title} className="h-full w-full object-contain" /> : <div className="grid h-full place-items-center"><Package className="h-16 w-16 text-muted-foreground/40" /></div>}
                  </div>
                  {discount && <span className="absolute left-4 top-4 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground">−{discount}%</span>}
                  <MarketplaceFavouriteButton productId={product.id} tenantId={null} sellerId={seller?.id ?? null} />
                  {images.length > 1 && <>
                    <button type="button" aria-label="Image précédente" onClick={() => setActiveImage((activeImage + images.length - 1) % images.length)} className="absolute left-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full border bg-card/95 shadow-soft"><ChevronLeft className="h-5 w-5" /></button>
                    <button type="button" aria-label="Image suivante" onClick={() => setActiveImage((activeImage + 1) % images.length)} className="absolute right-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full border bg-card/95 shadow-soft"><ChevronRight className="h-5 w-5" /></button>
                  </>}
                </div>
                {images.length > 1 && <div className="mt-3 flex gap-2 overflow-x-auto pb-1">{images.map((image, index) => <button key={image} type="button" aria-label={"Afficher l’image " + (index + 1)} aria-pressed={activeImage === index} onClick={() => setActiveImage(index)} className={"h-20 w-20 shrink-0 overflow-hidden rounded-xl border-2 bg-muted " + (activeImage === index ? "border-primary" : "border-border")}><img src={image} alt="" loading="lazy" className="h-full w-full object-cover" /></button>)}</div>}
              </section>

              <section className="flex min-w-0 flex-col">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[.14em] text-muted-foreground">
                  <span>{product.category || "Produit"}</span>
                  <span className="text-border">/</span>
                  <span className="normal-case tracking-normal">{seller?.store_name}</span>
                </div>
                <h1 className="mt-4 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{product.title}</h1>
                {averageRating !== null && <div className="mt-3 flex items-center gap-2 text-sm"><span className="inline-flex items-center gap-1 text-amber-600"><Star className="h-4 w-4" fill="currentColor" />{averageRating.toFixed(1)}</span><span className="text-muted-foreground">{reviews.length} avis vérifiés</span></div>}
                <div className="mt-5 flex flex-wrap items-baseline gap-3">
                  <span className="text-3xl font-semibold tracking-tight text-primary">{money(Number(product.price), product.currency)}</span>
                  {discount && <><span className="text-base text-muted-foreground line-through">{money(Number(product.compare_at_price), product.currency)}</span><span className="text-xs font-semibold text-primary">Économie de {discount}%</span></>}
                </div>
                <p className={"mt-4 inline-flex items-center gap-2 text-sm font-medium " + (Number(product.quantity) > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive")}>
                  <span className={"h-2 w-2 rounded-full " + (Number(product.quantity) > 0 ? "bg-emerald-600" : "bg-destructive")} />
                  {Number(product.quantity) > 0 ? "En stock · " + product.quantity + " disponible(s)" : "Rupture de stock"}
                </p>
                {product.description && <p className="mt-5 whitespace-pre-line text-sm leading-7 text-muted-foreground">{product.description}</p>}
                <div className="mt-6 flex flex-wrap gap-2 text-xs text-muted-foreground">
                  {product.sku && <span className="rounded-full border px-3 py-1.5">Réf. {product.sku}</span>}
                  {product.weight_grams && <span className="rounded-full border px-3 py-1.5">{(Number(product.weight_grams) / 1000).toLocaleString("fr-FR")} kg</span>}
                </div>

                <div className="mt-7 rounded-2xl border bg-card p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-sm font-medium">Quantité</span>
                    <div className="inline-flex h-11 items-center overflow-hidden rounded-full border">
                      <button type="button" aria-label="Diminuer la quantité" disabled={quantity <= 1} onClick={() => setQuantity((value) => Math.max(1, value - 1))} className="grid h-11 w-11 place-items-center text-lg disabled:opacity-40">−</button>
                      <span className="min-w-10 text-center text-sm font-semibold tabular-nums">{quantity}</span>
                      <button type="button" aria-label="Augmenter la quantité" disabled={quantity >= Number(product.quantity)} onClick={() => setQuantity((value) => Math.min(Number(product.quantity), value + 1))} className="grid h-11 w-11 place-items-center text-lg disabled:opacity-40">+</button>
                    </div>
                  </div>
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    <MarketplaceAddToCart productId={product.id} quantity={quantity} disabled={Number(product.quantity) <= 0} cartItem={{ product_id: product.id, tenant_id: null, seller_id: seller?.id ?? null, title: product.title, price: Number(product.price), currency: product.currency, image: images[0] ?? "", seller_name: seller?.store_name ?? "Boutique partenaire", seller_slug: seller?.store_slug ?? "", source_type: "external", shipping_fee: Number(seller?.shipping_fee ?? 0), available_quantity: Number(product.quantity), available: Number(product.quantity) > 0 }} />
                    <Button asChild variant="outline" className="h-11 rounded-full"><Link to="/marketplace/panier">Voir mon panier</Link></Button>
                  </div>
                  <div className="mt-4 grid gap-2 border-t pt-4 text-xs text-muted-foreground sm:grid-cols-2">
                    <span className="inline-flex items-center gap-2"><Truck className="h-4 w-4 text-primary" /> Livraison : {Number(seller?.shipping_fee ?? 0) > 0 ? money(Number(seller.shipping_fee), product.currency) : "à confirmer par le vendeur"}</span>
                    <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-primary" /> Paiement vérifié avant confirmation</span>
                  </div>
                </div>

                <div className="mt-5 rounded-2xl border bg-card p-5">
                  <div className="flex items-center gap-3">
                    <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl border bg-muted">{seller?.logo_url?.startsWith("https://") ? <img src={seller.logo_url} alt="" className="h-full w-full object-cover" /> : <Store className="h-5 w-5 text-primary" />}</div>
                    <div className="min-w-0 flex-1">
                      <Link to="/marketplace/boutique/$slug" params={{ slug: seller?.store_slug ?? "" }} className="font-semibold hover:text-primary">{seller?.store_name}</Link>
                      <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" />{[seller?.city, seller?.country].filter(Boolean).join(", ")}</p>
                    </div>
                    {seller?.verified_at && <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary"><BadgeCheck className="h-3.5 w-3.5" /> Vérifié</span>}
                  </div>
                  {seller?.description && <p className="mt-4 text-sm leading-6 text-muted-foreground">{seller.description}</p>}
                  {seller?.contact_phone && <a href={"tel:" + seller.contact_phone} className="mt-4 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-primary">Contacter le vendeur</a>}
                </div>
              </section>
            </div>

            <section className="mt-12 border-t pt-9">
              <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.15em] text-primary">Retours d’expérience</p><h2 className="mt-2 text-2xl font-semibold">Avis clients</h2></div>{averageRating !== null && <p className="text-sm text-muted-foreground">{averageRating.toFixed(1)}/5 · {reviews.length} avis</p>}</div>
              {reviews.length ? <div className="mt-5 grid gap-3 md:grid-cols-2">{reviews.map((review) => <article key={review.id} className="rounded-2xl border bg-card p-5"><div className="flex items-center justify-between gap-3"><div className="flex gap-0.5 text-amber-600">{Array.from({ length: 5 }, (_, index) => <Star key={index} className="h-4 w-4" fill={index < Number(review.rating) ? "currentColor" : "none"} />)}</div><span className="text-xs text-muted-foreground">{new Date(review.created_at).toLocaleDateString("fr-FR")}</span></div>{review.title && <h3 className="mt-3 font-semibold">{review.title}</h3>}{review.body && <p className="mt-2 text-sm leading-6 text-muted-foreground">{review.body}</p>}<p className="mt-4 text-[11px] font-semibold uppercase tracking-wide text-primary">Achat vérifié</p></article>)}</div> : <div className="mt-5 rounded-2xl border border-dashed bg-card px-6 py-9 text-center"><Star className="mx-auto h-7 w-7 text-muted-foreground/60" /><p className="mt-3 text-sm font-medium">Aucun avis publié pour ce produit.</p><p className="mt-1 text-xs text-muted-foreground">Les avis apparaîtront après un achat livré et vérifié.</p></div>}
            </section>

            {related.length > 0 && <section className="mt-12 border-t pt-9"><p className="text-xs font-semibold uppercase tracking-[.15em] text-primary">À explorer ensuite</p><h2 className="mt-2 text-2xl font-semibold">Produits similaires</h2><div className="marketplace-product-grid mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{related.map((item) => <article key={item.id} className="group relative overflow-hidden rounded-2xl border bg-card"><RelatedProductLink item={item}><div className="aspect-square bg-muted">{item.image ? <img src={item.image} alt={item.title} loading="lazy" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center"><Package className="h-8 w-8 text-muted-foreground/40" /></div>}</div><div className="p-3"><h3 className="line-clamp-2 min-h-10 text-sm font-medium">{item.title}</h3><p className="mt-2 text-sm font-semibold text-primary">{item.amount == null ? "Prix sur demande" : money(Number(item.amount), item.currency)}</p></div></RelatedProductLink></article>)}</div></section>}
          </>
        )}
      </div>
      <MarketplaceFooter />
    </main>
    </MarketplaceFavouritesProvider>
  );
}

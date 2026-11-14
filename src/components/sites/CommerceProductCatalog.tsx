import { Package, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getProductAvailability } from "@/modules/sites/product-availability";
import { groupCatalogProducts, type CatalogProduct } from "@/modules/sites/product-catalog";
import { safeExternalUrl } from "@/modules/sites/safe-external-url";

type Props = {
  products: CatalogProduct[];
  money: (amount: number) => string;
  add: (id: string, delta?: number, max?: number) => void;
  productHref: (id: string) => string;
  detailLabel?: string;
};

export function CommerceProductCatalog({ products, money, add, productHref, detailLabel = "Voir le produit" }: Props) {
  if (!products.length) return null;

  return (
    <div className="mt-6 space-y-8">
      {groupCatalogProducts(products).map((group) => (
        <section key={group.category} aria-label={`Catégorie ${group.category}`} className="min-w-0">
          <div className="mb-3 flex items-center gap-3 border-b pb-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-site/10 text-site"><Package className="h-4 w-4" /></span>
            <h3 className="min-w-0 flex-1 text-lg font-bold tracking-tight sm:text-xl">{group.category}</h3>
            <span className="rounded-full border bg-muted/50 px-2.5 py-1 text-xs font-semibold text-muted-foreground">{group.products.length} article{group.products.length > 1 ? "s" : ""}</span>
          </div>
          <div className="space-y-3">
            {group.products.map((product) => {
              const availability = getProductAvailability({ ...product.data, status: product.status ?? product.data.status });
              const price = Number(product.amount ?? product.data.price ?? 0);
              const compareAt = Number(product.data.compare_at_price ?? 0);
              const rawImage = typeof product.data.image === "string" ? product.data.image : "";
              const image = rawImage.startsWith("/api/public/media/") ? rawImage : safeExternalUrl(rawImage);
              return (
                <article key={product.id} className="group grid min-w-0 grid-cols-[100px_minmax(0,1fr)] overflow-hidden rounded-2xl border bg-card shadow-sm transition hover:border-site/40 hover:shadow-md sm:grid-cols-[150px_minmax(0,1fr)] lg:grid-cols-[210px_minmax(0,1fr)]">
                  {image && /\.(mp4|mov|webm)(?:[?#]|$)/i.test(image) ? (
                    <div className="relative flex min-h-[132px] items-center overflow-hidden bg-black sm:min-h-[160px] lg:min-h-[190px]">
                      <video
                        src={image}
                        aria-label={`Vidéo de ${product.title}`}
                        controls
                        playsInline
                        preload="metadata"
                        controlsList="nodownload"
                        className="h-full max-h-[240px] min-h-[132px] w-full object-contain sm:min-h-[160px] lg:min-h-[190px]"
                      />
                    </div>
                  ) : (
                    <a href={productHref(product.id)} aria-label={`Voir le produit ${product.title}`} className="relative block min-h-[132px] overflow-hidden bg-muted sm:min-h-[160px] lg:min-h-[190px]">
                      {image
                        ? <img src={image} alt={product.title} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                        : <span className="absolute inset-0 grid place-items-center text-muted-foreground"><Package className="h-8 w-8 sm:h-10 sm:w-10" /></span>}
                      {compareAt > price && <span className="absolute left-1.5 top-1.5 rounded-full bg-destructive px-2 py-1 text-[10px] font-bold text-destructive-foreground sm:left-3 sm:top-3 sm:text-xs">Promotion</span>}
                    </a>
                  )}
                  <div className="flex min-w-0 flex-col justify-between gap-3 p-3 sm:p-4 lg:flex-row lg:items-center lg:gap-6 lg:p-5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {product.data.brand && <span className="max-w-full truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground sm:text-xs">{String(product.data.brand)}</span>}
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold sm:text-xs ${availability.available ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300" : "bg-amber-500/10 text-amber-800 dark:text-amber-300"}`}>{availability.label}</span>
                      </div>
                      <a href={productHref(product.id)} className="mt-1.5 block max-w-full text-left text-sm font-bold leading-snug text-foreground transition hover:text-site sm:text-base lg:text-lg"><span className="line-clamp-2">{product.title}</span></a>
                      {product.data.description && <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground sm:line-clamp-3 sm:text-sm">{String(product.data.description)}</p>}
                      {product.data.sku && <p className="mt-2 text-[10px] text-muted-foreground sm:text-xs">Réf. {String(product.data.sku)}</p>}
                      <div className="mt-2 flex flex-wrap items-baseline gap-2">
                        <span className="text-base font-extrabold tracking-tight text-site sm:text-lg lg:text-xl">{money(price)}</span>
                        {compareAt > price && <span className="text-xs text-muted-foreground line-through sm:text-sm">{money(compareAt)}</span>}
                      </div>
                    </div>
                    <div className="flex min-w-0 flex-col items-stretch gap-2 border-t pt-3 sm:flex-row sm:justify-end lg:w-44 lg:shrink-0 lg:flex-col lg:items-stretch lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                      <a href={productHref(product.id)} className="inline-flex h-11 w-full min-w-0 items-center justify-center rounded-xl border border-input bg-background px-2 text-xs font-medium text-foreground transition hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:flex-1 lg:w-full">{detailLabel}</a>
                      <Button type="button" size="sm" style={{ backgroundColor: "var(--site-primary)", color: "var(--site-on-primary)" }} className="h-11 w-full min-w-0 rounded-xl px-2 text-xs font-semibold text-on-site sm:w-auto sm:flex-1 lg:w-full" disabled={!availability.available} onClick={() => { if (!availability.available) return; add(product.id, 1, availability.quantity ?? 99); toast.success(`${product.title} ajouté au panier !`); }}><ShoppingBag className="mr-1.5 h-3.5 w-3.5 shrink-0" />{availability.available ? "Ajouter au panier" : "Indisponible"}</Button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

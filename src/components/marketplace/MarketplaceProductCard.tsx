import { Link } from "@tanstack/react-router";
import { BadgeCheck, Package, Store } from "lucide-react";
import { MarketplaceAddToCart } from "@/components/marketplace/AddToCartButton";
import { MarketplaceFavouriteButton } from "@/components/marketplace/MarketplaceFavourites";

type Props = {
  product: any;
  sellerName?: string;
  sellerSlug?: string;
  shippingFee?: number;
  layout?: "grid" | "horizontal";
  showSeller?: boolean;
};

const money = (value: number | null, currency: string) => value == null
  ? "Prix sur demande"
  : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value) + " " + (currency || "XOF");

export function MarketplaceProductCard({ product, sellerName, sellerSlug, shippingFee = 0, layout = "grid", showSeller = true }: Props) {
  const price = product.amount ?? product.price ?? null;
  const previous = product.compareAtPrice ?? product.compare_at_price ?? null;
  const hasDiscount = previous != null && price != null && Number(previous) > Number(price);
  const discount = hasDiscount ? Math.round((1 - Number(price) / Number(previous)) * 100) : null;
  const available = product.available === true;
  const availabilityLabel = available ? "Disponible" : product.available === false ? "Indisponible" : "Disponibilité à confirmer";
  const seller = sellerName ?? product.tenantName ?? product.sellerName ?? product.seller?.storeName ?? "Boutique partenaire";
  const slug = sellerSlug ?? product.tenantSlug ?? product.sellerSlug ?? product.seller?.storeSlug ?? "";
  const image = typeof product.image === "string" ? product.image : product.images?.[0] ?? "";
  const sourceType = product.sourceType ?? "eloogo";
  const horizontal = layout === "horizontal";

  return (
    <article className={"marketplace-product-card group relative min-w-0 overflow-hidden border border-border bg-card transition duration-300 hover:border-primary/30 hover:shadow-elegant " + (horizontal ? "flex gap-3 rounded-2xl p-3 sm:gap-5 sm:p-4" : "flex h-full flex-col rounded-[1.15rem]")}>
      <div className={"marketplace-product-image relative min-w-0 overflow-hidden bg-muted " + (horizontal ? "aspect-square w-28 shrink-0 rounded-xl sm:w-40" : "aspect-square w-full")}>
        <Link to="/marketplace/p/$productId" params={{ productId: product.id }} aria-label={"Voir " + product.title} className="block h-full w-full">
          {image ? (
            <img
              src={image}
              alt={product.title}
              width={640}
              height={640}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.035]"
            />
          ) : (
            <div className="grid h-full place-items-center"><Package className="h-9 w-9 text-muted-foreground/45" /></div>
          )}
        </Link>
        {discount !== null && <span className="absolute left-2 top-2 rounded-full bg-primary px-2.5 py-1 text-[10px] font-bold text-primary-foreground shadow-sm">−{discount}%</span>}
        <MarketplaceFavouriteButton productId={product.id} tenantId={sourceType === "eloogo" ? product.tenantId : null} sellerId={sourceType === "external" ? product.sellerId : null} />
      </div>

      <div className={"flex min-w-0 flex-1 flex-col " + (horizontal ? "py-1" : "p-3 sm:p-4")}>
        <div className="flex min-w-0 items-center justify-between gap-2">
          {showSeller && <span className="min-w-0 truncate text-[10px] font-semibold uppercase tracking-[.08em] text-muted-foreground sm:text-[11px]">{seller}</span>}
          {product.sellerVerified && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-primary" aria-label="Boutique vérifiée" />}
        </div>
        <Link to="/marketplace/p/$productId" params={{ productId: product.id }} className="mt-1.5 line-clamp-2 min-h-10 text-[13px] font-semibold leading-5 text-card-foreground transition hover:text-primary sm:text-sm">
          {product.title}
        </Link>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-[15px] font-extrabold tracking-tight text-foreground sm:text-lg">{money(price == null ? null : Number(price), product.currency)}</span>
          {hasDiscount && <span className="text-[11px] text-muted-foreground line-through sm:text-xs">{money(Number(previous), product.currency)}</span>}
        </div>
        <p className={"mt-2 flex items-center gap-1.5 text-[11px] font-medium " + (available ? "text-success" : product.available === false ? "text-destructive" : "text-muted-foreground")}>
          <span className={"h-1.5 w-1.5 shrink-0 rounded-full " + (available ? "bg-success" : product.available === false ? "bg-destructive" : "bg-muted-foreground")} />
          <span className="truncate">{availabilityLabel}</span>
        </p>
        {(product.sellerCity || product.sellerCountry) && <p className="mt-1 truncate text-[11px] text-muted-foreground">{[product.sellerCity, product.sellerCountry].filter(Boolean).join(", ")}</p>}
        <div className="mt-auto pt-3">
          {slug && <Link to="/marketplace/boutique/$slug" params={{ slug }} className="mb-2 inline-flex max-w-full items-center gap-1 truncate text-[11px] font-medium text-muted-foreground hover:text-primary"><Store className="h-3 w-3 shrink-0" /> Voir la boutique</Link>}
          <MarketplaceAddToCart productId={product.id} compact disabled={!available || price == null} cartItem={{
            product_id: product.id,
            tenant_id: sourceType === "eloogo" ? product.tenantId ?? product.tenant_id ?? null : null,
            seller_id: sourceType === "external" ? product.sellerId ?? product.seller_id ?? null : null,
            title: product.title,
            price: Number(price ?? 0),
            currency: product.currency || "XOF",
            image,
            seller_name: seller,
            seller_slug: slug,
            source_type: sourceType,
            shipping_fee: shippingFee,
            available_quantity: product.quantity ?? product.available_quantity ?? null,
            available,
          }} />
        </div>
      </div>
    </article>
  );
}

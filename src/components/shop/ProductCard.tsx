import { Link } from "@tanstack/react-router";
import { Volume2 } from "lucide-react";
import { lowestPrice, productImages, stockOf, type ShopProduct } from "@/modules/shop/api";
import { formatMoney, initials } from "@/modules/shop/format";
import { useShop } from "@/modules/shop/shop-context";
import { speak } from "@/modules/shop/voice";

export function ProductCard({ product, index = 0 }: { product: ShopProduct; index?: number }) {
  const { t, lang, bcp47 } = useShop();
  const image = productImages(product)[0];
  const available = product.variants.some((v) => v.active && stockOf(v) > 0);
  const price = lowestPrice(product);
  const compare = Number(product.compare_at_price_minor ?? 0);
  const discount = compare > price ? Math.round((1 - price / compare) * 100) : 0;
  const locale = lang === "fr" ? "fr-FR" : "en-US";
  const readAloud = () => {
    void speak(`${product.title}. ${formatMoney(price, product.currency, locale)}.`, bcp47);
  };
  return (
    <article
      className="eg-card eg-rise relative flex flex-col overflow-hidden"
      style={{ animationDelay: `${Math.min(index, 12) * 40}ms` }}
    >
      <Link
        to="/shop/p/$id"
        params={{ id: product.id }}
        className="block"
        aria-label={product.title}
      >
        <div className="eg-img relative aspect-[4/5] w-full">
          {image?.url ? (
            <img
              src={image.url}
              alt={image.alt_text || product.title}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div
              className="grid h-full w-full place-items-center eg-display text-5xl font-bold"
              style={{ color: "var(--gold)" }}
            >
              {initials(product.title)}
            </div>
          )}
          {discount > 0 ? (
            <span
              className="absolute left-3 top-3 rounded-full px-2.5 py-1 text-xs font-extrabold"
              style={{ background: "var(--ink)", color: "var(--gold-2)" }}
            >
              -{discount}%
            </span>
          ) : null}
          {!available ? (
            <div className="absolute inset-0 grid place-items-center bg-white/70 text-sm font-extrabold uppercase tracking-wider">
              {t("out_of_stock")}
            </div>
          ) : null}
        </div>
        <div className="space-y-1 p-4 pb-2">
          <p
            className="truncate text-xs font-semibold uppercase tracking-wider"
            style={{ color: "var(--muted)" }}
          >
            {product.store.name}
          </p>
          <h3 className="line-clamp-2 min-h-[2.6em] text-[15px] font-bold leading-snug">
            {product.title}
          </h3>
        </div>
      </Link>
      <div className="mt-auto flex items-end justify-between gap-2 px-4 pb-4">
        <div>
          {compare > price ? (
            <p className="text-xs line-through" style={{ color: "var(--muted)" }}>
              {formatMoney(compare, product.currency, locale)}
            </p>
          ) : null}
          <p className="text-lg font-extrabold">{formatMoney(price, product.currency, locale)}</p>
        </div>
        <button
          type="button"
          onClick={readAloud}
          className="grid h-11 w-11 place-items-center rounded-full border"
          style={{ borderColor: "var(--line)" }}
          aria-label={`${t("listen")} : ${product.title}`}
        >
          <Volume2 className="h-5 w-5" aria-hidden />
        </button>
      </div>
    </article>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:gap-5 md:grid-cols-3 lg:grid-cols-4" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="eg-card overflow-hidden">
          <div className="aspect-[4/5] animate-pulse" style={{ background: "#efe6d2" }} />
          <div className="space-y-2 p-4">
            <div className="h-3 w-1/3 animate-pulse rounded" style={{ background: "#efe6d2" }} />
            <div className="h-4 w-4/5 animate-pulse rounded" style={{ background: "#efe6d2" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

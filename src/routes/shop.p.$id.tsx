import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Check, Loader2, Minus, Plus, ShoppingBag, Store, Volume2, VolumeX } from "lucide-react";
import { describeError, productImages, shopApi, stockOf } from "@/modules/shop/api";
import { formatMoney, initials } from "@/modules/shop/format";
import { useShop } from "@/modules/shop/shop-context";
import { speak, stopSpeaking } from "@/modules/shop/voice";

export const Route = createFileRoute("/shop/p/$id")({ component: ProductPage });

function ProductPage() {
  const { id } = Route.useParams();
  const { t, lang, bcp47, addToCart } = useShop();
  const locale = lang === "fr" ? "fr-FR" : "en-US";
  const query = useQuery({
    queryKey: ["shop-product", id],
    queryFn: () => shopApi.product(id),
    retry: false,
  });
  const product = query.data;
  const images = useMemo(() => (product ? productImages(product) : []), [product]);
  const variants = useMemo(() => (product?.variants ?? []).filter((v) => v.active), [product]);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [imageIndex, setImageIndex] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    if (!variantId && variants.length > 0)
      setVariantId((variants.find((v) => stockOf(v) > 0) ?? variants[0])?.id ?? null);
  }, [variants, variantId]);
  useEffect(() => () => stopSpeaking(), []);

  if (query.isLoading)
    return (
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-2">
        <div
          className="aspect-square animate-pulse rounded-3xl"
          style={{ background: "#efe6d2" }}
        />
        <div className="space-y-4">
          <div className="h-8 w-3/4 animate-pulse rounded" style={{ background: "#efe6d2" }} />
          <div className="h-6 w-1/3 animate-pulse rounded" style={{ background: "#efe6d2" }} />
        </div>
      </div>
    );
  if (query.isError || !product)
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <p className="eg-display text-2xl font-bold">{t("error_catalog")}</p>
        <Link to="/shop" className="eg-ink-btn mt-6 inline-block rounded-full px-6 py-3">
          {t("continue_shopping")}
        </Link>
      </div>
    );

  const variant = variants.find((v) => v.id === variantId) ?? null;
  const stock = variant ? stockOf(variant) : 0;
  const price = Number(variant?.price_minor ?? product.price_minor);
  const compare = Number(product.compare_at_price_minor ?? 0);
  const image = images[imageIndex] ?? images[0];

  const add = async () => {
    if (!variant) return;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      await addToCart(variant.id, quantity, product.currency);
      setDone(true);
    } catch (e) {
      setError(describeError(e, lang));
    } finally {
      setBusy(false);
    }
  };
  const listen = async () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    const text =
      `${product.title}. ${formatMoney(price, product.currency, locale)}. ${product.short_description ?? ""} ${product.description ?? ""}`.slice(
        0,
        900,
      );
    await speak(text, bcp47);
    setSpeaking(false);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="grid gap-8 md:grid-cols-2 md:gap-12">
        <div>
          <div
            className="eg-img aspect-square overflow-hidden rounded-3xl border"
            style={{ borderColor: "var(--line)" }}
          >
            {image?.url ? (
              <img
                src={image.url}
                alt={image.alt_text || product.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                className="eg-display grid h-full w-full place-items-center text-7xl font-bold"
                style={{ color: "var(--gold)" }}
              >
                {initials(product.title)}
              </div>
            )}
          </div>
          {images.length > 1 ? (
            <div className="eg-scroll mt-3 flex gap-2 overflow-x-auto">
              {images.map((img, i) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setImageIndex(i)}
                  aria-label={`${i + 1}/${images.length}`}
                  aria-current={i === imageIndex}
                  className="eg-img h-20 w-20 shrink-0 overflow-hidden rounded-2xl border-2"
                  style={{ borderColor: i === imageIndex ? "var(--gold)" : "var(--line)" }}
                >
                  <img src={img.url ?? ""} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div>
          <Link
            to="/shop/s/$slug"
            params={{ slug: product.store.slug }}
            className="inline-flex items-center gap-2 text-sm font-bold"
            style={{ color: "var(--gold)" }}
          >
            <Store className="h-4 w-4" aria-hidden />
            {t("sold_by")} {product.store.name}
          </Link>
          <h1 className="eg-display mt-2 text-3xl font-bold leading-tight sm:text-4xl">
            {product.title}
          </h1>
          {product.brand ? (
            <p className="mt-1 text-sm font-semibold" style={{ color: "var(--muted)" }}>
              {t("brand_label")} : {product.brand}
            </p>
          ) : null}
          <div className="mt-5 flex items-end gap-3">
            <p className="text-4xl font-extrabold">
              {formatMoney(price, product.currency, locale)}
            </p>
            {compare > price ? (
              <p className="pb-1 text-lg line-through" style={{ color: "var(--muted)" }}>
                {formatMoney(compare, product.currency, locale)}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => void listen()}
            className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-full border px-5 font-bold"
            style={{ borderColor: "var(--line)", background: "#fff" }}
          >
            {speaking ? (
              <VolumeX className="h-5 w-5" aria-hidden />
            ) : (
              <Volume2 className="h-5 w-5" aria-hidden />
            )}
            {speaking ? t("stop") : t("listen_description")}
          </button>

          {variants.length > 1 ? (
            <fieldset className="mt-6">
              <legend className="eg-label">{t("choose_variant")}</legend>
              <div className="flex flex-wrap gap-2">
                {variants.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      setVariantId(v.id);
                      setQuantity(1);
                      setDone(false);
                    }}
                    disabled={stockOf(v) === 0}
                    aria-pressed={v.id === variantId}
                    className="eg-chip min-h-12 disabled:opacity-40"
                    style={{ padding: "10px 20px" }}
                  >
                    {v.title || v.sku}
                  </button>
                ))}
              </div>
            </fieldset>
          ) : null}

          <p
            className="mt-5 text-sm font-bold"
            style={{ color: stock > 0 ? "var(--emerald)" : "var(--danger)" }}
          >
            {stock === 0
              ? t("out_of_stock")
              : stock <= 5
                ? t("only_left", { n: stock })
                : t("in_stock")}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-4">
            <div
              className="flex items-center rounded-full border bg-white"
              style={{ borderColor: "var(--line)" }}
              role="group"
              aria-label={t("quantity")}
            >
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="grid h-12 w-12 place-items-center"
                aria-label="-"
              >
                <Minus className="h-5 w-5" aria-hidden />
              </button>
              <span className="w-10 text-center text-lg font-extrabold" aria-live="polite">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(Math.max(stock, 1), q + 1))}
                className="grid h-12 w-12 place-items-center"
                aria-label="+"
              >
                <Plus className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <button
              type="button"
              onClick={() => void add()}
              disabled={busy || stock === 0 || !variant}
              className="eg-gold-btn inline-flex min-h-14 flex-1 items-center justify-center gap-3 rounded-full px-8 text-base"
            >
              {busy ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
              ) : done ? (
                <Check className="h-5 w-5" aria-hidden />
              ) : (
                <ShoppingBag className="h-5 w-5" aria-hidden />
              )}
              {done ? t("added") : t("add_to_cart")}
            </button>
          </div>
          {error ? (
            <p
              role="alert"
              className="mt-3 text-sm font-semibold"
              style={{ color: "var(--danger)" }}
            >
              {error}
            </p>
          ) : null}
          {done ? (
            <Link to="/shop/cart" className="mt-3 inline-block font-bold underline">
              {t("nav_cart")} →
            </Link>
          ) : null}

          {product.description || product.short_description ? (
            <section className="mt-10 border-t pt-6" style={{ borderColor: "var(--line)" }}>
              <h2 className="eg-display mb-2 text-xl font-bold">{t("description")}</h2>
              <p className="whitespace-pre-line leading-relaxed" style={{ color: "#344054" }}>
                {product.description || product.short_description}
              </p>
              {product.condition ? (
                <p className="mt-3 text-sm">
                  <b>{t("condition")}</b> : {product.condition}
                </p>
              ) : null}
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

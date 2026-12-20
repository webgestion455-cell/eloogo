import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { describeError } from "@/modules/shop/api";
import { formatMoney, initials } from "@/modules/shop/format";
import { useShop } from "@/modules/shop/shop-context";

export const Route = createFileRoute("/shop/cart")({ component: CartPage });

function CartPage() {
  const { t, lang, cart, cartLoading, setLineQuantity, removeLine } = useShop();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const locale = lang === "fr" ? "fr-FR" : "en-US";
  const currency = cart.currency ?? "XOF";
  const run = async (key: string, action: () => Promise<void>) => {
    setPending(key);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(describeError(e, lang));
    } finally {
      setPending(null);
    }
  };

  if (!cartLoading && cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <span className="eg-mic mx-auto mb-6 h-20 w-20">
          <ShoppingBag className="h-9 w-9" aria-hidden />
        </span>
        <h1 className="eg-display text-3xl font-bold">{t("cart_empty")}</h1>
        <p className="mt-2" style={{ color: "var(--muted)" }}>
          {t("cart_empty_text")}
        </p>
        <Link to="/shop" className="eg-ink-btn mt-8 inline-block rounded-full px-8 py-4">
          {t("continue_shopping")}
        </Link>
      </div>
    );
  }
  const canCheckout = cart.items.length > 0 && cart.items.every((i) => i.available);
  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_380px]">
      <section aria-labelledby="cart-title">
        <h1 id="cart-title" className="eg-display mb-6 text-3xl font-bold">
          {t("cart_title")}
        </h1>
        <ul className="space-y-4">
          {cart.items.map((item) => (
            <li
              key={item.id}
              className="eg-card flex gap-4 p-3 sm:p-4"
              style={{ opacity: pending === item.id ? 0.6 : 1 }}
            >
              <div className="eg-img h-24 w-24 shrink-0 overflow-hidden rounded-2xl sm:h-28 sm:w-28">
                {item.imageUrl ? (
                  <img src={item.imageUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div
                    className="eg-display grid h-full w-full place-items-center text-2xl font-bold"
                    style={{ color: "var(--gold)" }}
                  >
                    {initials(item.productTitle)}
                  </div>
                )}
              </div>
              <div className="flex min-w-0 flex-1 flex-col">
                <p
                  className="text-xs font-semibold uppercase tracking-wider"
                  style={{ color: "var(--muted)" }}
                >
                  {item.storeName}
                </p>
                <h2 className="line-clamp-2 font-bold">{item.productTitle}</h2>
                {item.variantTitle ? (
                  <p className="text-sm" style={{ color: "var(--muted)" }}>
                    {item.variantTitle}
                  </p>
                ) : null}
                {!item.available ? (
                  <p className="text-sm font-bold" style={{ color: "var(--danger)" }}>
                    {t("unavailable")}
                  </p>
                ) : null}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
                  <div
                    className="flex items-center rounded-full border"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <button
                      type="button"
                      disabled={item.quantity <= 1 || pending !== null}
                      onClick={() =>
                        void run(item.id, () =>
                          setLineQuantity(item.variantId, item.quantity - 1, item.currency),
                        )
                      }
                      className="grid h-11 w-11 place-items-center disabled:opacity-40"
                      aria-label="-"
                    >
                      <Minus className="h-4 w-4" aria-hidden />
                    </button>
                    <span className="w-8 text-center font-extrabold">{item.quantity}</span>
                    <button
                      type="button"
                      disabled={item.quantity >= item.stockAvailable || pending !== null}
                      onClick={() =>
                        void run(item.id, () =>
                          setLineQuantity(item.variantId, item.quantity + 1, item.currency),
                        )
                      }
                      className="grid h-11 w-11 place-items-center disabled:opacity-40"
                      aria-label="+"
                    >
                      <Plus className="h-4 w-4" aria-hidden />
                    </button>
                  </div>
                  <p className="text-lg font-extrabold">
                    {formatMoney(item.lineTotalMinor, item.currency, locale)}
                  </p>
                  <button
                    type="button"
                    disabled={pending !== null}
                    onClick={() => void run(item.id, () => removeLine(item.id))}
                    className="grid h-11 w-11 place-items-center rounded-full border"
                    style={{ borderColor: "var(--line)" }}
                    aria-label={t("remove")}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
        {error ? (
          <p role="alert" className="mt-4 font-semibold" style={{ color: "var(--danger)" }}>
            {error}
          </p>
        ) : null}
      </section>
      <aside className="eg-card h-fit p-6 lg:sticky lg:top-24">
        <dl className="space-y-3">
          <div className="flex justify-between">
            <dt>{t("subtotal")}</dt>
            <dd className="font-extrabold">{formatMoney(cart.subtotalMinor, currency, locale)}</dd>
          </div>
          <div className="flex justify-between text-sm" style={{ color: "var(--muted)" }}>
            <dt>{t("shipping")}</dt>
            <dd className="max-w-[55%] text-right">{t("shipping_next")}</dd>
          </div>
        </dl>
        <Link
          to="/shop/checkout"
          aria-disabled={!canCheckout}
          className={`eg-gold-btn mt-6 flex min-h-14 items-center justify-center rounded-full text-base ${canCheckout ? "" : "pointer-events-none opacity-50"}`}
        >
          {t("checkout")}
        </Link>
        <Link to="/shop" className="mt-3 block text-center text-sm font-bold underline">
          {t("continue_shopping")}
        </Link>
      </aside>
    </div>
  );
}

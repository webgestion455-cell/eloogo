import { useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Loader2,
  Mic,
  Package,
  Search,
  ShoppingBag,
  Volume2,
  Wallet,
  X,
  RotateCcw,
} from "lucide-react";
import {
  one,
  productImages,
  shopApi,
  stockOf,
  type ShopProduct,
  type ShopVariant,
} from "@/modules/shop/api";
import { formatMoney } from "@/modules/shop/format";
import { parseIntent, normalize } from "@/modules/shop/intent";
import { isFullySupported } from "@/modules/shop/languages";
import { lastOrder, useShop } from "@/modules/shop/shop-context";
import { statusLabel } from "@/modules/shop/status";
import { hasVoiceFor, listenOnce, speak, stopSpeaking, voiceSupport } from "@/modules/shop/voice";

type Message = { from: "user" | "assistant"; text: string };
type Stage = "idle" | "pick_variant" | "confirm_add";
export type VoiceAssistantHandle = { open: () => void };

const T = {
  fr: {
    found: (n: number) => `J’ai trouvé ${n} produit${n > 1 ? "s" : ""}.`,
    none: (q: string) => `Je n’ai rien trouvé pour « ${q} ». Essayez avec d’autres mots.`,
    pickProduct: "Dites le numéro du produit qui vous intéresse.",
    item: (i: number, title: string, price: string) => `Numéro ${i} : ${title}, ${price}.`,
    options: (title: string) => `Vous avez choisi ${title}. Voici les options.`,
    pickVariant: "Quelle option voulez-vous ? Dites son numéro.",
    askAdd: (title: string, price: string, qty: number) =>
      `${title}, ${price}${qty > 1 ? `, quantité ${qty}` : ""}. Voulez-vous l’ajouter au panier ? Dites oui ou non.`,
    added: (count: number, total: string) =>
      `C’est ajouté. Votre panier contient ${count} article${count > 1 ? "s" : ""} pour ${total}. Dites « commander » pour continuer, ou cherchez un autre produit.`,
    outOfStock: "Ce produit est épuisé pour le moment.",
    chooseFirst: "Choisissez d’abord un produit. Dites par exemple : je veux des chaussures.",
    cartEmpty: "Votre panier est vide.",
    cartRead: (lines: string, total: string) =>
      `Dans votre panier : ${lines}. Total des articles : ${total}. La livraison est calculée avec votre adresse avant le paiement.`,
    checkoutOpen:
      "Je vous ouvre la page de commande. Remplissez votre adresse, vous pouvez la dicter avec les boutons micro. Je vous demanderai de confirmer avant tout paiement.",
    nothingToConfirm: "Il n’y a rien à confirmer pour le moment.",
    confirmed: "Commande confirmée. Je vous redirige vers le paiement sécurisé.",
    cancelled: "D’accord, j’annule.",
    noOrder: "Je ne trouve pas de commande récente sur cet appareil.",
    orderStatus: (num: string, status: string) => `Votre commande ${num} est : ${status}.`,
    lastEvent: (label: string) => `Dernier événement de livraison : ${label}.`,
    help: "Je peux chercher un produit, vous lire les prix, ajouter au panier, changer la quantité, ouvrir la commande et suivre votre colis. Dites par exemple : je veux des chaussures noires.",
    unknown: "Je n’ai pas compris. Dites par exemple : je veux des chaussures noires.",
    qtySet: (qty: number) => `Quantité ${qty}.`,
    error: "Une erreur est survenue. Réessayez.",
    noMic: "Je n’ai rien entendu. Touchez le micro et parlez.",
    stockLimit: (n: number) => `Il n’en reste que ${n}.`,
    unit: "pièce",
  },
  en: {
    found: (n: number) => `I found ${n} product${n > 1 ? "s" : ""}.`,
    none: (q: string) => `I found nothing for “${q}”. Try different words.`,
    pickProduct: "Say the number of the product you like.",
    item: (i: number, title: string, price: string) => `Number ${i}: ${title}, ${price}.`,
    options: (title: string) => `You chose ${title}. Here are the options.`,
    pickVariant: "Which option do you want? Say its number.",
    askAdd: (title: string, price: string, qty: number) =>
      `${title}, ${price}${qty > 1 ? `, quantity ${qty}` : ""}. Do you want to add it to your cart? Say yes or no.`,
    added: (count: number, total: string) =>
      `Added. Your cart has ${count} item${count > 1 ? "s" : ""} for ${total}. Say “checkout” to continue, or search for another product.`,
    outOfStock: "This product is sold out for now.",
    chooseFirst: "Choose a product first. For example say: I want black shoes.",
    cartEmpty: "Your cart is empty.",
    cartRead: (lines: string, total: string) =>
      `In your cart: ${lines}. Items total: ${total}. Delivery is calculated from your address before payment.`,
    checkoutOpen:
      "Opening the checkout page. Fill in your address, you can dictate it with the microphone buttons. I will ask you to confirm before any payment.",
    nothingToConfirm: "There is nothing to confirm right now.",
    confirmed: "Order confirmed. Redirecting you to secure payment.",
    cancelled: "Okay, cancelled.",
    noOrder: "I can’t find a recent order on this device.",
    orderStatus: (num: string, status: string) => `Your order ${num} is: ${status}.`,
    lastEvent: (label: string) => `Latest delivery event: ${label}.`,
    help: "I can search products, read prices aloud, add to your cart, change quantities, open checkout and track your parcel. For example say: I want black shoes.",
    unknown: "I didn’t understand. For example say: I want black shoes.",
    qtySet: (qty: number) => `Quantity ${qty}.`,
    error: "Something went wrong. Please try again.",
    noMic: "I heard nothing. Tap the microphone and speak.",
    stockLimit: (n: number) => `Only ${n} left.`,
    unit: "piece",
  },
} as const;

export const VoiceAssistant = forwardRef<VoiceAssistantHandle>(
  function VoiceAssistant(_props, ref) {
    const { t, lang, langCode, bcp47, cart, addToCart } = useShop();
    const navigate = useNavigate();
    const copy = T[lang];
    const locale = lang === "fr" ? "fr-FR" : "en-US";

    const [open, setOpen] = useState(false);
    const [listening, setListening] = useState(false);
    const [busy, setBusy] = useState(false);
    const [interim, setInterim] = useState("");
    const [messages, setMessages] = useState<Message[]>([]);
    const [results, setResults] = useState<ShopProduct[]>([]);
    const [variantChoices, setVariantChoices] = useState<ShopVariant[]>([]);
    const [notice, setNotice] = useState<string | null>(null);
    const [typed, setTyped] = useState("");
    const [showTyped, setShowTyped] = useState(false);
    const recognition = useRef<{ stop: () => void } | null>(null);
    const bodyRef = useRef<HTMLDivElement | null>(null);
    const session = useRef<{
      results: ShopProduct[];
      product: ShopProduct | null;
      variants: ShopVariant[];
      variant: ShopVariant | null;
      quantity: number;
      stage: Stage;
      last: string;
    }>({
      results: [],
      product: null,
      variants: [],
      variant: null,
      quantity: 1,
      stage: "idle",
      last: "",
    });

    const supportedLanguage = isFullySupported(langCode);
    const support = typeof window === "undefined" ? { stt: false, tts: false } : voiceSupport();
    const canSpeak = typeof window !== "undefined" && hasVoiceFor(bcp47);

    useImperativeHandle(ref, () => ({ open: () => setOpen(true) }), []);
    useEffect(() => {
      if (open && messages.length === 0)
        setMessages([{ from: "assistant", text: t("voice_greeting") }]);
    }, [open, messages.length, t]);
    useEffect(() => {
      bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: "smooth" });
    }, [messages, results, variantChoices]);
    useEffect(
      () => () => {
        stopSpeaking();
        recognition.current?.stop();
      },
      [],
    );

    const say = useCallback(
      async (text: string) => {
        session.current.last = text;
        setMessages((previous) => [...previous, { from: "assistant", text }]);
        if (support.tts) {
          const spoken = await speak(text, bcp47);
          setNotice(spoken ? null : t("voice_no_tts"));
        }
      },
      [bcp47, support.tts, t],
    );

    const price = useCallback(
      (minor: number | string, currency: string) => formatMoney(minor, currency, locale),
      [locale],
    );
    const priceOf = (variant: ShopVariant, product: ShopProduct) =>
      price(variant.price_minor ?? product.price_minor, product.currency);
    const availableVariants = (product: ShopProduct) =>
      product.variants.filter((v) => v.active && stockOf(v) > 0);

    const askAdd = useCallback(async () => {
      const { product, variant, quantity } = session.current;
      if (!product || !variant) return;
      session.current.stage = "confirm_add";
      setVariantChoices([]);
      await say(
        copy.askAdd(
          `${product.title}${variant.title && availableVariants(product).length > 1 ? ` (${variant.title})` : ""}`,
          priceOf(variant, product),
          quantity,
        ),
      );
    }, [copy, say]); // eslint-disable-line react-hooks/exhaustive-deps

    const selectProduct = useCallback(
      async (index: number) => {
        const product = session.current.results[index - 1];
        if (!product) {
          await say(copy.pickProduct);
          return;
        }
        const variants = availableVariants(product);
        session.current.product = product;
        session.current.variants = variants;
        session.current.quantity = 1;
        if (variants.length === 0) {
          session.current.stage = "idle";
          await say(copy.outOfStock);
          return;
        }
        if (variants.length === 1) {
          session.current.variant = variants[0] ?? null;
          await askAdd();
          return;
        }
        session.current.variant = null;
        session.current.stage = "pick_variant";
        setVariantChoices(variants);
        const lines = variants
          .slice(0, 5)
          .map((v, i) => copy.item(i + 1, v.title || copy.unit, priceOf(v, product)))
          .join(" ");
        await say(`${copy.options(product.title)} ${lines} ${copy.pickVariant}`);
      },
      [askAdd, copy, say],
    );

    const selectVariant = useCallback(
      async (index: number) => {
        const variant = session.current.variants[index - 1];
        if (!variant) {
          await say(copy.pickVariant);
          return;
        }
        session.current.variant = variant;
        await askAdd();
      },
      [askAdd, copy, say],
    );

    const commitAdd = useCallback(async () => {
      const { product, variant, quantity } = session.current;
      if (!product || !variant) {
        await say(copy.chooseFirst);
        return;
      }
      const stock = stockOf(variant);
      const qty = Math.min(quantity, stock);
      try {
        await addToCart(variant.id, qty, product.currency);
        const fresh = await shopApi.cart();
        const count = fresh.items.reduce((sum, item) => sum + item.quantity, 0);
        session.current.stage = "idle";
        setVariantChoices([]);
        await say(
          copy.added(count, price(fresh.subtotalMinor, fresh.currency ?? product.currency)),
        );
      } catch {
        await say(copy.error);
      }
    }, [addToCart, copy, price, say]);

    const readCart = useCallback(async () => {
      const fresh = await shopApi.cart();
      if (fresh.items.length === 0) {
        await say(copy.cartEmpty);
        return;
      }
      const lines = fresh.items.map((item) => `${item.quantity} ${item.productTitle}`).join(", ");
      void navigate({ to: "/shop/cart" });
      await say(copy.cartRead(lines, price(fresh.subtotalMinor, fresh.currency ?? "XOF")));
    }, [copy, navigate, price, say]);

    const track = useCallback(async () => {
      const number = lastOrder();
      if (!number) {
        await say(copy.noOrder);
        return;
      }
      try {
        const order = await shopApi.order(number);
        void navigate({ to: "/shop/orders/$orderNumber", params: { orderNumber: number } });
        const shipment = order.seller_orders.map((so) => one(so.shipment)).find(Boolean) ?? null;
        const latest = shipment?.events
          ?.slice()
          .sort((a, b) => +new Date(b.event_at) - +new Date(a.event_at))[0];
        await say(
          `${copy.orderStatus(order.order_number, statusLabel(order.status, lang))}${latest ? ` ${copy.lastEvent(latest.event_label)}` : ""}`,
        );
      } catch {
        await say(copy.noOrder);
      }
    }, [copy, lang, navigate, say]);

    const matchByName = (text: string, names: Array<string | null | undefined>): number => {
      const spoken = normalize(text);
      const index = names.findIndex(
        (name) => name && (spoken.includes(normalize(name)) || normalize(name).includes(spoken)),
      );
      return index >= 0 ? index + 1 : 0;
    };

    const handleText = useCallback(
      async (raw: string) => {
        const text = raw.trim();
        if (!text) return;
        setMessages((previous) => [...previous, { from: "user", text }]);
        setBusy(true);
        try {
          const s = session.current;
          if (s.stage === "pick_variant") {
            const byName = matchByName(
              text,
              s.variants.map((v) => v.title),
            );
            if (byName) {
              await selectVariant(byName);
              return;
            }
          }
          const intent = parseIntent(text, lang);
          switch (intent.type) {
            case "search": {
              const { items } = await shopApi.products({ q: intent.query, limit: 5 });
              s.results = items;
              s.product = null;
              s.variant = null;
              s.stage = "idle";
              setResults(items);
              setVariantChoices([]);
              if (items.length === 0) {
                await say(copy.none(intent.query));
                break;
              }
              const spoken = items
                .slice(0, 3)
                .map((p, i) =>
                  copy.item(
                    i + 1,
                    p.title,
                    price(
                      Math.min(
                        ...p.variants.filter((v) => v.active).map((v) => Number(v.price_minor)),
                      ),
                      p.currency,
                    ),
                  ),
                )
                .join(" ");
              await say(`${copy.found(items.length)} ${spoken} ${copy.pickProduct}`);
              break;
            }
            case "select":
              if (s.stage === "pick_variant") await selectVariant(intent.index);
              else await selectProduct(intent.index);
              break;
            case "quantity": {
              if (!s.variant) {
                await say(copy.chooseFirst);
                break;
              }
              const stock = stockOf(s.variant);
              s.quantity = Math.max(1, Math.min(intent.quantity, stock));
              if (intent.quantity > stock) await say(copy.stockLimit(stock));
              await say(copy.qtySet(s.quantity));
              await askAdd();
              break;
            }
            case "add":
              if (intent.quantity && s.variant)
                s.quantity = Math.max(1, Math.min(intent.quantity, stockOf(s.variant)));
              if (s.product && s.variant) await commitAdd();
              else if (s.product && s.stage === "pick_variant") await say(copy.pickVariant);
              else if (s.results.length === 1) await selectProduct(1);
              else await say(copy.chooseFirst);
              break;
            case "confirm":
              if (s.stage === "confirm_add") {
                await commitAdd();
                break;
              }
              {
                const detail = { handled: false };
                window.dispatchEvent(new CustomEvent("shop:voice-confirm", { detail }));
                await say(detail.handled ? copy.confirmed : copy.nothingToConfirm);
              }
              break;
            case "cancel":
              s.stage = "idle";
              setVariantChoices([]);
              await say(copy.cancelled);
              break;
            case "cart":
              await readCart();
              break;
            case "checkout":
              if (cart.items.length === 0) {
                await say(copy.cartEmpty);
                break;
              }
              void navigate({ to: "/shop/checkout" });
              await say(copy.checkoutOpen);
              break;
            case "track":
              await track();
              break;
            case "repeat":
              await say(s.last || copy.help);
              break;
            case "help":
              await say(copy.help);
              break;
            default:
              await say(copy.unknown);
          }
        } catch {
          await say(copy.error);
        } finally {
          setBusy(false);
        }
      },
      [
        askAdd,
        cart.items.length,
        commitAdd,
        copy,
        lang,
        navigate,
        price,
        readCart,
        say,
        selectProduct,
        selectVariant,
        track,
      ],
    );

    const toggleMic = () => {
      setNotice(null);
      if (listening) {
        recognition.current?.stop();
        return;
      }
      stopSpeaking();
      setInterim("");
      setListening(true);
      recognition.current = listenOnce(bcp47, {
        onInterim: setInterim,
        onFinal: (text) => {
          setInterim("");
          void handleText(text);
        },
        onError: (code) => {
          setListening(false);
          if (code === "not-allowed" || code === "service-not-allowed")
            setNotice(t("voice_denied"));
          else if (code === "no-speech") void say(copy.noMic);
        },
        onEnd: () => {
          setListening(false);
          setInterim("");
        },
      });
      if (!recognition.current) setListening(false);
    };

    const quick = (type: "search" | "cart" | "checkout" | "repeat" | "track") => {
      if (type === "search") {
        setShowTyped(true);
        return;
      }
      void handleText(
        type === "cart"
          ? lang === "fr"
            ? "mon panier"
            : "my cart"
          : type === "checkout"
            ? lang === "fr"
              ? "commander"
              : "checkout"
            : type === "repeat"
              ? lang === "fr"
                ? "répète"
                : "repeat"
              : lang === "fr"
                ? "ma commande"
                : "my order",
      );
    };

    if (!open) return null;
    const micDisabled = !support.stt || !supportedLanguage;

    return (
      <div
        className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
        role="dialog"
        aria-modal="true"
        aria-label={t("voice_title")}
      >
        <button
          type="button"
          className="absolute inset-0 bg-black/50"
          aria-label="Close"
          onClick={() => {
            stopSpeaking();
            recognition.current?.stop();
            setOpen(false);
          }}
        />
        <div
          className="relative flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[28px] bg-[var(--ivory)] shadow-2xl sm:rounded-[28px]"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div
            className="flex items-center justify-between px-5 py-4 text-white"
            style={{ background: "linear-gradient(160deg,#0b1220,#151e35)" }}
          >
            <div className="flex items-center gap-3">
              <span className="eg-mic h-10 w-10">
                <Mic className="h-5 w-5" aria-hidden />
              </span>
              <div>
                <p className="eg-display text-lg font-bold leading-none">ElooGo Voice</p>
                <p className="text-xs text-white/60">{t("voice_title")}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                recognition.current?.stop();
                setOpen(false);
              }}
              className="grid h-11 w-11 place-items-center rounded-full bg-white/10"
              aria-label="Close"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>

          <div
            ref={bodyRef}
            className="flex-1 space-y-3 overflow-y-auto px-4 py-4"
            aria-live="polite"
          >
            {!supportedLanguage ? (
              <div
                className="rounded-2xl border p-4 text-sm"
                style={{ borderColor: "var(--gold)", background: "var(--gold-soft)" }}
              >
                <p className="font-bold">{t("lang_pending_title")}</p>
                <p className="mt-1">{t("lang_pending_text")}</p>
              </div>
            ) : null}
            {supportedLanguage && !support.stt ? (
              <p className="rounded-2xl border p-3 text-sm" style={{ borderColor: "var(--line)" }}>
                {t("voice_unsupported")}
              </p>
            ) : null}
            {supportedLanguage && support.stt && !canSpeak && support.tts ? (
              <p className="rounded-2xl border p-3 text-sm" style={{ borderColor: "var(--line)" }}>
                {t("voice_no_tts")}
              </p>
            ) : null}
            {notice ? (
              <p className="rounded-2xl border p-3 text-sm" style={{ borderColor: "var(--line)" }}>
                {notice}
              </p>
            ) : null}
            {messages.map((message, i) => (
              <div
                key={i}
                className={message.from === "user" ? "flex justify-end" : "flex justify-start"}
              >
                <p
                  className="max-w-[88%] rounded-2xl px-4 py-3 text-[15px] leading-relaxed"
                  style={
                    message.from === "user"
                      ? { background: "var(--ink)", color: "#fff" }
                      : { background: "#fff", border: "1px solid var(--line)" }
                  }
                >
                  {message.text}
                </p>
              </div>
            ))}
            {listening || interim ? (
              <div className="flex items-center gap-3 px-2">
                <div className="eg-bars" aria-hidden>
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </div>
                <span className="text-sm" style={{ color: "var(--muted)" }}>
                  {interim || t("voice_listening")}
                </span>
              </div>
            ) : null}
            {busy ? (
              <div
                className="flex items-center gap-2 px-2 text-sm"
                style={{ color: "var(--muted)" }}
              >
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                {t("voice_thinking")}
              </div>
            ) : null}

            {variantChoices.length > 0 ? (
              <div className="grid gap-2">
                {variantChoices.slice(0, 6).map((variant, i) => (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => void handleText(String(i + 1))}
                    className="flex min-h-14 items-center gap-3 rounded-2xl border bg-white px-4 text-left"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <span
                      className="grid h-9 w-9 place-items-center rounded-full text-base font-extrabold"
                      style={{ background: "var(--gold-soft)" }}
                    >
                      {i + 1}
                    </span>
                    <span className="flex-1 font-bold">{variant.title || copy.unit}</span>
                    <span className="font-extrabold">
                      {session.current.product ? priceOf(variant, session.current.product) : ""}
                    </span>
                  </button>
                ))}
              </div>
            ) : results.length > 0 ? (
              <div className="grid gap-2">
                {results.map((product, i) => {
                  const image = productImages(product)[0];
                  const lowest = Math.min(
                    ...product.variants.filter((v) => v.active).map((v) => Number(v.price_minor)),
                  );
                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => void handleText(String(i + 1))}
                      className="flex items-center gap-3 rounded-2xl border bg-white p-2 pr-4 text-left"
                      style={{ borderColor: "var(--line)" }}
                    >
                      <span
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-base font-extrabold"
                        style={{ background: "var(--gold-soft)" }}
                      >
                        {i + 1}
                      </span>
                      <span className="eg-img h-20 w-20 shrink-0 overflow-hidden rounded-xl">
                        {image?.url ? (
                          <img src={image.url} alt="" className="h-full w-full object-cover" />
                        ) : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 block text-sm font-bold">
                          {product.title}
                        </span>
                        <span className="block text-base font-extrabold">
                          {price(lowest, product.currency)}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          <div className="border-t bg-white px-4 pb-4 pt-3" style={{ borderColor: "var(--line)" }}>
            {showTyped ? (
              <form
                className="mb-3 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = typed;
                  setTyped("");
                  void handleText(v);
                }}
              >
                <input
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  className="eg-input"
                  placeholder={t("voice_try")}
                  aria-label={t("voice_type")}
                />
                <button type="submit" className="eg-ink-btn rounded-2xl px-5">
                  {t("voice_send")}
                </button>
              </form>
            ) : null}
            <div className="grid grid-cols-4 gap-2 text-[11px] font-bold">
              {(
                [
                  ["search", Search, t("act_search")],
                  ["cart", ShoppingBag, t("act_cart")],
                  ["checkout", Wallet, t("act_checkout")],
                  ["track", Package, t("act_track")],
                ] as const
              ).map(([type, Icon, label]) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => quick(type)}
                  className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl border"
                  style={{ borderColor: "var(--line)" }}
                >
                  <Icon className="h-6 w-6" aria-hidden />
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-3">
              <button
                type="button"
                onClick={() => quick("repeat")}
                className="grid h-14 w-14 place-items-center rounded-full border"
                style={{ borderColor: "var(--line)" }}
                aria-label={t("act_repeat")}
              >
                <RotateCcw className="h-5 w-5" aria-hidden />
              </button>
              <button
                type="button"
                onClick={toggleMic}
                disabled={micDisabled}
                className="eg-mic mx-auto h-20 w-20 disabled:opacity-40"
                data-live={listening}
                aria-pressed={listening}
                aria-label={t("voice_tap")}
              >
                <Mic className="h-9 w-9" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => void say(session.current.last || copy.help)}
                className="grid h-14 w-14 place-items-center rounded-full border"
                style={{ borderColor: "var(--line)" }}
                aria-label={t("listen")}
              >
                <Volume2 className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <p className="mt-2 text-center text-xs" style={{ color: "var(--muted)" }}>
              {listening ? t("voice_listening") : t("voice_tap")}
            </p>
          </div>
        </div>
      </div>
    );
  },
);

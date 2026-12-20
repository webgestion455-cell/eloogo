import { useEffect, useRef, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2, LocateFixed, Lock, MapPin } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  describeError,
  shopApi,
  type AddressSuggestion,
  type CheckoutResult,
  type ShopOrder,
} from "@/modules/shop/api";
import { SHOP_COUNTRIES, formatMoney, type ShopCountryCode } from "@/modules/shop/format";
import { rememberOrder, useShop } from "@/modules/shop/shop-context";
import { DictateButton } from "@/components/shop/Dictate";

export const Route = createFileRoute("/shop/checkout")({ component: CheckoutPage });

type Form = {
  fullName: string;
  phone: string;
  email: string;
  country: ShopCountryCode;
  line1: string;
  city: string;
  region: string;
  latitude: number | null;
  longitude: number | null;
};

function CheckoutPage() {
  const { t, lang, cart, cartLoading, refreshCart } = useShop();
  const navigate = useNavigate();
  const locale = lang === "fr" ? "fr-FR" : "en-US";
  const [form, setForm] = useState<Form>({
    fullName: "",
    phone: "",
    email: "",
    country: "BJ",
    line1: "",
    city: "",
    region: "",
    latitude: null,
    longitude: null,
  });
  const [signedIn, setSignedIn] = useState(false);
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [geo, setGeo] = useState<string | null>(null);
  const [placed, setPlaced] = useState<{ result: CheckoutResult; order: ShopOrder | null } | null>(
    null,
  );
  const placedRef = useRef(placed);
  placedRef.current = placed;
  const set = <K extends keyof Form>(key: K, value: Form[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  useEffect(() => {
    void supabase.auth
      .getUser()
      .then(({ data }) => {
        if (data.user?.email) {
          setSignedIn(true);
          setForm((f) => ({ ...f, email: data.user!.email! }));
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (form.line1.trim().length < 3 || placed) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void shopApi
        .addressSuggestions(form.line1.trim(), form.country)
        .then(setSuggestions)
        .catch(() => setSuggestions([]));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [form.line1, form.country, placed]);

  const pay = (result: CheckoutResult | undefined) => {
    if (result?.checkout_url) window.location.assign(result.checkout_url);
  };
  useEffect(() => {
    const onConfirm = (event: Event) => {
      const current = placedRef.current;
      if (!current?.result.checkout_url) return;
      (event as CustomEvent<{ handled: boolean }>).detail.handled = true;
      pay(current.result);
    };
    window.addEventListener("shop:voice-confirm", onConfirm);
    return () => window.removeEventListener("shop:voice-confirm", onConfirm);
  }, []);

  const useMyPosition = () => {
    setGeo(null);
    if (!("geolocation" in navigator)) {
      setGeo(t("position_error"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setForm((f) => ({ ...f, latitude: p.coords.latitude, longitude: p.coords.longitude }));
        setGeo(t("position_ok"));
      },
      () => setGeo(t("position_error")),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (form.latitude === null || form.longitude === null) {
      setError(
        lang === "fr"
          ? "Choisissez une suggestion d’adresse ou utilisez votre position."
          : "Pick an address suggestion or use your location.",
      );
      return;
    }
    setBusy(true);
    try {
      const idempotencyKey = `${crypto.randomUUID().replace(/-/g, "")}${Date.now().toString(36)}`;
      const result = await shopApi.checkout({
        currency: "XOF",
        buyerEmail: form.email.trim(),
        idempotencyKey,
        paymentMethod: "fedapay",
        shippingAddress: {
          fullName: form.fullName.trim(),
          phone: form.phone.trim(),
          line1: form.line1.trim(),
          city: form.city.trim(),
          ...(form.region.trim() ? { region: form.region.trim() } : {}),
          countryCode: form.country,
          latitude: form.latitude,
          longitude: form.longitude,
        },
      });
      rememberOrder(result.order_number);
      const order = await shopApi.order(result.order_number).catch(() => null);
      await refreshCart();
      if (result.status === "paid") {
        void navigate({
          to: "/shop/orders/$orderNumber",
          params: { orderNumber: result.order_number },
        });
        return;
      }
      setPlaced({ result, order });
    } catch (e) {
      setError(describeError(e, lang));
    } finally {
      setBusy(false);
    }
  };

  if (!cartLoading && cart.items.length === 0 && !placed) {
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <p className="eg-display text-2xl font-bold">{t("cart_empty")}</p>
        <Link to="/shop" className="eg-ink-btn mt-6 inline-block rounded-full px-8 py-4">
          {t("continue_shopping")}
        </Link>
      </div>
    );
  }

  const currency = cart.currency ?? "XOF";
  if (placed) {
    const { result, order } = placed;
    return (
      <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
        <h1 className="eg-display mb-2 text-3xl font-bold">{t("step_confirm")}</h1>
        <p className="mb-6 font-semibold" style={{ color: "var(--muted)" }}>
          {result.order_number}
        </p>
        <section className="eg-card space-y-3 p-6" aria-label={t("summary")}>
          {order?.seller_orders
            .flatMap((so) => so.items)
            .map((item) => (
              <div key={item.id} className="flex justify-between gap-4 text-sm">
                <span>
                  {item.quantity} × {item.product_title_snapshot}
                </span>
                <span className="font-bold">
                  {formatMoney(item.line_total_minor, result.currency, locale)}
                </span>
              </div>
            ))}
          {order ? (
            <>
              <hr style={{ borderColor: "var(--line)" }} />
              <div className="flex justify-between">
                <span>{t("subtotal")}</span>
                <b>{formatMoney(order.subtotal_minor, result.currency, locale)}</b>
              </div>
              <div className="flex justify-between">
                <span>{t("shipping")}</span>
                <b>{formatMoney(order.shipping_total_minor, result.currency, locale)}</b>
              </div>
            </>
          ) : null}
          <div
            className="flex justify-between border-t pt-3 text-xl"
            style={{ borderColor: "var(--line)" }}
          >
            <span className="font-bold">{t("total")}</span>
            <b>{formatMoney(result.grand_total_minor, result.currency, locale)}</b>
          </div>
        </section>
        {result.checkout_url ? (
          <>
            <button
              type="button"
              onClick={() => pay(result)}
              className="eg-gold-btn mt-6 flex min-h-16 w-full items-center justify-center gap-3 rounded-full text-lg"
            >
              <Lock className="h-5 w-5" aria-hidden />
              {t("confirm_pay")} · {formatMoney(result.grand_total_minor, result.currency, locale)}
            </button>
            <p className="mt-3 text-center text-sm" style={{ color: "var(--muted)" }}>
              {t("payment_secure")}
              <br />
              {t("confirm_note")}
              <br />
              <b>{t("say_confirm")}</b>
            </p>
          </>
        ) : (
          <div className="eg-card mt-6 p-5">
            <p className="font-semibold">{t("payment_retry")}</p>
            <Link
              to="/shop/orders/$orderNumber"
              params={{ orderNumber: result.order_number }}
              className="eg-ink-btn mt-4 inline-block rounded-full px-6 py-3"
            >
              {t("order_title")} {result.order_number}
            </Link>
          </div>
        )}
      </div>
    );
  }

  const field = "eg-input";
  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_340px]">
      <form onSubmit={(e) => void submit(e)} className="space-y-5">
        <h1 className="eg-display text-3xl font-bold">{t("checkout_title")}</h1>
        <div>
          <label className="eg-label" htmlFor="ck-name">
            {t("full_name")}
          </label>
          <div className="flex gap-2">
            <input
              id="ck-name"
              className={field}
              required
              minLength={2}
              autoComplete="name"
              value={form.fullName}
              onChange={(e) => set("fullName", e.target.value)}
            />
            <DictateButton onText={(v) => set("fullName", v)} />
          </div>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="eg-label" htmlFor="ck-country">
              {t("country")}
            </label>
            <select
              id="ck-country"
              className={field}
              value={form.country}
              onChange={(e) => {
                set("country", e.target.value as ShopCountryCode);
                set("latitude", null);
                set("longitude", null);
              }}
            >
              {SHOP_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {lang === "fr" ? c.fr : c.en}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="eg-label" htmlFor="ck-phone">
              {t("phone")}
            </label>
            <input
              id="ck-phone"
              className={field}
              required
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              minLength={8}
              value={form.phone}
              onChange={(e) => set("phone", e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className="eg-label" htmlFor="ck-email">
            {t("email")}
          </label>
          <input
            id="ck-email"
            className={field}
            required
            type="email"
            autoComplete="email"
            readOnly={signedIn}
            value={form.email}
            onChange={(e) => set("email", e.target.value)}
          />
        </div>
        <div>
          <label className="eg-label" htmlFor="ck-line1">
            {t("address")}
          </label>
          <div className="flex gap-2">
            <input
              id="ck-line1"
              className={field}
              required
              minLength={3}
              autoComplete="street-address"
              placeholder={t("address_hint")}
              value={form.line1}
              onChange={(e) => {
                set("line1", e.target.value);
                set("latitude", null);
                set("longitude", null);
              }}
            />
            <DictateButton onText={(v) => set("line1", v)} />
          </div>
          {suggestions.length > 0 ? (
            <ul
              className="mt-2 overflow-hidden rounded-2xl border bg-white"
              style={{ borderColor: "var(--line)" }}
              aria-label={t("suggestions")}
            >
              {suggestions.map((s) => (
                <li key={s.label}>
                  <button
                    type="button"
                    onClick={() => {
                      setForm((f) => ({
                        ...f,
                        line1: s.line1,
                        city: s.city || f.city,
                        region: s.region || f.region,
                        latitude: s.latitude,
                        longitude: s.longitude,
                      }));
                      setSuggestions([]);
                    }}
                    className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left text-sm hover:bg-[var(--gold-soft)]"
                  >
                    <MapPin className="h-4 w-4 shrink-0" aria-hidden />
                    {s.label}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <button
            type="button"
            onClick={useMyPosition}
            className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-full border px-5 text-sm font-bold"
            style={{ borderColor: "var(--line)", background: "#fff" }}
          >
            <LocateFixed className="h-4 w-4" aria-hidden />
            {t("use_position")}
          </button>
          {geo ? (
            <span className="ml-3 text-sm font-semibold" role="status">
              {geo}
            </span>
          ) : null}
          {form.latitude !== null ? (
            <span className="ml-3 text-sm font-semibold" style={{ color: "var(--emerald)" }}>
              ✓
            </span>
          ) : null}
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="eg-label" htmlFor="ck-city">
              {lang === "fr" ? "Ville" : "City"}
            </label>
            <div className="flex gap-2">
              <input
                id="ck-city"
                className={field}
                required
                minLength={2}
                autoComplete="address-level2"
                value={form.city}
                onChange={(e) => set("city", e.target.value)}
              />
              <DictateButton onText={(v) => set("city", v)} />
            </div>
          </div>
          <div>
            <label className="eg-label" htmlFor="ck-region">
              {lang === "fr" ? "Région (facultatif)" : "Region (optional)"}
            </label>
            <input
              id="ck-region"
              className={field}
              autoComplete="address-level1"
              value={form.region}
              onChange={(e) => set("region", e.target.value)}
            />
          </div>
        </div>
        {error ? (
          <p role="alert" className="font-semibold" style={{ color: "var(--danger)" }}>
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={busy}
          className="eg-ink-btn flex min-h-14 w-full items-center justify-center gap-3 rounded-full text-base"
        >
          {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : null}
          {t("calc_continue")}
        </button>
        <p className="text-center text-sm" style={{ color: "var(--muted)" }}>
          {t("calc_note")}
        </p>
      </form>
      <aside className="eg-card h-fit p-6 lg:sticky lg:top-24">
        <h2 className="eg-display mb-4 text-xl font-bold">{t("summary")}</h2>
        <ul className="space-y-2 text-sm">
          {cart.items.map((i) => (
            <li key={i.id} className="flex justify-between gap-3">
              <span className="truncate">
                {i.quantity} × {i.productTitle}
              </span>
              <b>{formatMoney(i.lineTotalMinor, i.currency, locale)}</b>
            </li>
          ))}
        </ul>
        <div
          className="mt-4 flex justify-between border-t pt-3 font-bold"
          style={{ borderColor: "var(--line)" }}
        >
          <span>{t("subtotal")}</span>
          <span>{formatMoney(cart.subtotalMinor, currency, locale)}</span>
        </div>
        <p className="mt-2 text-xs" style={{ color: "var(--muted)" }}>
          {t("shipping_next")}
        </p>
      </aside>
    </div>
  );
}

import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Volume2 } from "lucide-react";
import { describeError, one, shopApi } from "@/modules/shop/api";
import { formatMoney } from "@/modules/shop/format";
import { rememberOrder, useShop } from "@/modules/shop/shop-context";
import { statusLabel } from "@/modules/shop/status";
import { speak } from "@/modules/shop/voice";
import { DeliveryPanel } from "@/components/shop/DeliveryPanel";
import { useEffect } from "react";

export const Route = createFileRoute("/shop/orders/$orderNumber")({
  validateSearch: (s: Record<string, unknown>) => ({
    payment_return: s["payment_return"] === "1" || s["payment_return"] === 1 ? 1 : undefined,
  }),
  component: OrderPage,
});

function OrderPage() {
  const { orderNumber } = Route.useParams();
  const { payment_return } = Route.useSearch();
  const { t, lang, bcp47, refreshCart } = useShop();
  const locale = lang === "fr" ? "fr-FR" : "en-US";
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const query = useQuery({
    queryKey: ["shop-order", orderNumber],
    queryFn: () => shopApi.order(orderNumber),
    retry: false,
    refetchInterval: (q) =>
      payment_return && q.state.data?.status === "pending_payment" ? 5_000 : false,
  });
  const order = query.data;
  useEffect(() => {
    rememberOrder(orderNumber);
    if (order?.status && order.status !== "pending_payment") void refreshCart();
  }, [orderNumber, order?.status, refreshCart]);

  if (query.isLoading)
    return (
      <div className="grid place-items-center py-32">
        <Loader2 className="h-8 w-8 animate-spin" aria-hidden />
      </div>
    );
  if (query.isError || !order)
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <p className="eg-display text-2xl font-bold">{t("order_not_found")}</p>
        <p className="mt-2" style={{ color: "var(--muted)" }}>
          {t("order_needs_device")}
        </p>
        <Link to="/shop" className="eg-ink-btn mt-6 inline-block rounded-full px-8 py-4">
          {t("continue_shopping")}
        </Link>
      </div>
    );

  const receipt = one(order.receipt);
  const status = statusLabel(order.status, lang);
  const retry = async () => {
    setPaying(true);
    setError(null);
    try {
      const r = await shopApi.retryPayment(order.order_number);
      if (r.checkout_url) window.location.assign(r.checkout_url);
      else await query.refetch();
    } catch (e) {
      setError(describeError(e, lang));
    } finally {
      setPaying(false);
    }
  };
  const readStatus = () => {
    void speak(
      `${t("order_title")} ${order.order_number}. ${t("order_status")} : ${status}. ${t("total")} ${formatMoney(order.grand_total_minor, order.currency, locale)}.`,
      bcp47,
    );
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      {payment_return && order.status !== "pending_payment" ? (
        <p
          className="mb-6 flex items-center gap-2 rounded-2xl p-4 font-bold"
          style={{ background: "#e6f6f1", color: "var(--emerald)" }}
        >
          <CheckCircle2 className="h-5 w-5" aria-hidden />
          {t("payment_confirmed")}
        </p>
      ) : null}
      {payment_return && order.status === "pending_payment" ? (
        <p
          className="mb-6 flex items-center gap-2 rounded-2xl p-4 font-bold"
          style={{ background: "var(--gold-soft)" }}
        >
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          {t("payment_pending")}
        </p>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p
            className="text-sm font-bold uppercase tracking-widest"
            style={{ color: "var(--gold)" }}
          >
            {t("order_title")}
          </p>
          <h1 className="eg-display text-3xl font-bold">{order.order_number}</h1>
        </div>
        <span
          className="rounded-full px-4 py-2 text-sm font-extrabold"
          style={{ background: "var(--ink)", color: "var(--gold-2)" }}
        >
          {status}
        </span>
      </div>
      <button
        type="button"
        onClick={readStatus}
        className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-full border px-5 font-bold"
        style={{ borderColor: "var(--line)", background: "#fff" }}
      >
        <Volume2 className="h-5 w-5" aria-hidden />
        {t("listen")}
      </button>

      {order.seller_orders.map((so) => {
        const shipment = one(so.shipment);
        const storeName = one(so.store)?.name;
        const events = (shipment?.events ?? [])
          .slice()
          .sort((a, b) => +new Date(b.event_at) - +new Date(a.event_at));
        return (
          <section key={so.id} className="eg-card mt-6 p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-extrabold">{storeName}</h2>
              <span className="text-sm font-bold" style={{ color: "var(--muted)" }}>
                {statusLabel(so.status, lang)}
              </span>
            </div>
            <ul className="space-y-2 text-sm">
              {so.items.map((i) => (
                <li key={i.id} className="flex justify-between gap-3">
                  <span>
                    {i.quantity} × {i.product_title_snapshot}
                  </span>
                  <b>{formatMoney(i.line_total_minor, order.currency, locale)}</b>
                </li>
              ))}
            </ul>
            <h3 className="mt-5 text-sm font-extrabold uppercase tracking-wider">
              {t("tracking")}
            </h3>
            {shipment?.tracking_number ? (
              <p className="mt-1 text-sm">
                {shipment.carrier_code} ·{" "}
                {shipment.tracking_url ? (
                  <a className="underline" href={shipment.tracking_url} rel="noopener noreferrer">
                    {shipment.tracking_number}
                  </a>
                ) : (
                  shipment.tracking_number
                )}
              </p>
            ) : null}
            {events.length === 0 ? (
              <p className="mt-2 text-sm" style={{ color: "var(--muted)" }}>
                {t("no_events")}
              </p>
            ) : (
              <ol className="mt-3 space-y-3 border-l-2 pl-5" style={{ borderColor: "var(--gold)" }}>
                {events.map((e, i) => (
                  <li key={i} className="text-sm">
                    <b>{e.event_label}</b>
                    <br />
                    <span style={{ color: "var(--muted)" }}>
                      {new Date(e.event_at).toLocaleString(locale)}
                      {e.location ? ` · ${e.location}` : ""}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        );
      })}

      <DeliveryPanel
        orderNumber={order.order_number}
        stores={Object.fromEntries(
          order.seller_orders.map((so) => [so.id, one(so.store)?.name ?? ""]),
        )}
      />

      <section className="eg-card mt-6 space-y-2 p-5">
        <div className="flex justify-between">
          <span>{t("subtotal")}</span>
          <b>{formatMoney(order.subtotal_minor, order.currency, locale)}</b>
        </div>
        <div className="flex justify-between">
          <span>{t("shipping")}</span>
          <b>{formatMoney(order.shipping_total_minor, order.currency, locale)}</b>
        </div>
        <div
          className="flex justify-between border-t pt-2 text-xl"
          style={{ borderColor: "var(--line)" }}
        >
          <span className="font-bold">{t("total")}</span>
          <b>{formatMoney(order.grand_total_minor, order.currency, locale)}</b>
        </div>
        {receipt ? (
          <p className="pt-2 text-sm" style={{ color: "var(--muted)" }}>
            {t("receipt")} {receipt.receipt_number}
          </p>
        ) : null}
      </section>
      {order.status === "pending_payment" ? (
        <button
          type="button"
          onClick={() => void retry()}
          disabled={paying}
          className="eg-gold-btn mt-6 flex min-h-14 w-full items-center justify-center rounded-full text-base"
        >
          {paying ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : t("pay_now")}
        </button>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 font-semibold" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

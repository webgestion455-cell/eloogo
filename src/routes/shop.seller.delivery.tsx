import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { ShopApiError, describeError, shopApi } from "@/modules/shop/api";
import { formatMoney } from "@/modules/shop/format";
import { useShop } from "@/modules/shop/shop-context";
import { statusLabel } from "@/modules/shop/status";

export const Route = createFileRoute("/shop/seller/delivery")({ component: SellerDelivery });

function SellerDelivery() {
  const { lang } = useShop();
  const fr = lang === "fr";
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["shop-seller-workspace"],
    queryFn: () => shopApi.sellerWorkspace(),
    retry: false,
  });
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ id: string; text: string; ok: boolean } | null>(null);

  if (query.isLoading) return <p className="p-10 text-center">…</p>;
  if (query.isError) {
    const needsLogin = query.error instanceof ShopApiError && query.error.status === 401;
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <p className="font-bold">{describeError(query.error, lang)}</p>
        {needsLogin ? (
          <Link
            to="/shop/login"
            search={{ next: "seller" }}
            className="eg-ink-btn mt-5 inline-block rounded-full px-8 py-3"
          >
            {fr ? "Se connecter" : "Sign in"}
          </Link>
        ) : null}
      </div>
    );
  }
  const shipped = (query.data?.orders ?? []).filter((o) =>
    ["shipped", "in_transit"].includes(o.status),
  );
  const submit = async (event: FormEvent, id: string) => {
    event.preventDefault();
    setBusy(id);
    setMessage(null);
    try {
      await shopApi.verifyDeliveryCode(id, (codes[id] ?? "").trim());
      setMessage({
        id,
        ok: true,
        text: fr
          ? "Livraison confirmée. Les fonds sont libérés."
          : "Delivery confirmed. Funds released.",
      });
      await queryClient.invalidateQueries({ queryKey: ["shop-seller-workspace"] });
    } catch (e) {
      setMessage({ id, ok: false, text: describeError(e, lang) });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="eg-display mb-2 text-3xl font-bold">
        {fr ? "Confirmer une livraison" : "Confirm a delivery"}
      </h1>
      <p className="mb-6 text-sm" style={{ color: "var(--muted)" }}>
        {fr
          ? "Saisissez le code à 6 chiffres que l’acheteur vous donne à la remise du colis. Le code est à usage unique : 5 essais, puis blocage de 30 minutes."
          : "Enter the 6-digit code the buyer gives you at hand-over. The code is single-use: 5 attempts, then a 30-minute lock."}
      </p>
      {shipped.length === 0 ? (
        <p className="eg-card p-8 text-center">
          {fr ? "Aucune commande en cours de livraison." : "No orders out for delivery."}
        </p>
      ) : null}
      <div className="space-y-4">
        {shipped.map((order) => (
          <form
            key={order.id}
            onSubmit={(e) => void submit(e, order.id)}
            className="eg-card space-y-3 p-5"
          >
            <div className="flex justify-between">
              <b>
                {order.items.map((i) => `${i.quantity} × ${i.product_title_snapshot}`).join(", ")}
              </b>
              <span className="text-sm font-bold" style={{ color: "var(--muted)" }}>
                {statusLabel(order.status, lang)} ·{" "}
                {formatMoney(order.subtotal_minor, order.currency, fr ? "fr-FR" : "en-US")}
              </span>
            </div>
            <div className="flex gap-2">
              <input
                className="eg-input tracking-[.4em]"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                aria-label={fr ? "Code de livraison" : "Delivery code"}
                placeholder="••••••"
                value={codes[order.id] ?? ""}
                onChange={(e) =>
                  setCodes((c) => ({ ...c, [order.id]: e.target.value.replace(/\D/g, "") }))
                }
              />
              <button
                type="submit"
                disabled={busy === order.id}
                className="eg-gold-btn inline-flex min-h-[52px] items-center gap-2 rounded-2xl px-6"
              >
                <KeyRound className="h-4 w-4" aria-hidden />
                {fr ? "Valider" : "Confirm"}
              </button>
            </div>
            {message?.id === order.id ? (
              <p
                role="status"
                className="font-semibold"
                style={{ color: message.ok ? "var(--emerald)" : "var(--danger)" }}
              >
                {message.text}
              </p>
            ) : null}
          </form>
        ))}
      </div>
    </div>
  );
}

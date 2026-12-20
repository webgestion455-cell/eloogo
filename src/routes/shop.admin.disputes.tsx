import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Gavel, Hourglass, Lock, Scale } from "lucide-react";
import { ShopApiError, describeError, one, shopApi, type AdminDispute } from "@/modules/shop/api";
import { formatMoney } from "@/modules/shop/format";
import { useShop } from "@/modules/shop/shop-context";

export const Route = createFileRoute("/shop/admin/disputes")({ component: AdminDisputes });

const ACTIVE = ["awaiting_seller", "awaiting_buyer", "under_review"];

function AdminDisputes() {
  const { lang } = useShop();
  const fr = lang === "fr";
  const locale = fr ? "fr-FR" : "en-US";
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["shop-admin-disputes"],
    queryFn: () => shopApi.adminDisputes(),
    retry: false,
  });
  const [note, setNote] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (query.isLoading) return <p className="p-10 text-center">…</p>;
  if (query.isError) {
    const needsLogin = query.error instanceof ShopApiError && query.error.status === 401;
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <p className="font-bold">{describeError(query.error, lang)}</p>
        {needsLogin ? (
          <Link
            to="/shop/login"
            search={{ next: "admin" }}
            className="eg-ink-btn mt-5 inline-block rounded-full px-8 py-3"
          >
            {fr ? "Se connecter" : "Sign in"}
          </Link>
        ) : null}
      </div>
    );
  }
  const data = query.data!;
  const run = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: ["shop-admin-disputes"] });
    } catch (e) {
      setError(describeError(e, lang));
    } finally {
      setBusy(null);
    }
  };
  const cards = [
    {
      icon: Gavel,
      label: fr ? "Litiges actifs" : "Active disputes",
      value: String(data.summary.activeDisputes),
    },
    {
      icon: Hourglass,
      label: fr ? "Livraisons en période de contestation" : "Deliveries in contest window",
      value: String(data.summary.awaitingContestWindow),
    },
    {
      icon: Lock,
      label: fr ? "Fonds bloqués (internes)" : "Funds on hold (internal)",
      value:
        Object.entries(data.summary.heldFundsByCurrency)
          .map(([currency, amount]) => formatMoney(amount, currency, locale))
          .join(" · ") || formatMoney(0, "XOF", locale),
    },
  ];
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="eg-display mb-1 text-3xl font-bold">ElooGo Dispute Center</h1>
      <p className="mb-6 text-sm" style={{ color: "var(--muted)" }}>
        {fr
          ? "Les fonds bloqués sont retenus dans le grand livre interne d’ElooGo ; ce n’est pas un compte séquestre réglementé."
          : "Funds on hold are retained in ElooGo’s internal ledger; this is not a regulated escrow account."}
      </p>
      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        {cards.map(({ icon: Icon, label, value }) => (
          <div key={label} className="eg-card p-5">
            <Icon className="mb-2 h-6 w-6" style={{ color: "var(--gold)" }} aria-hidden />
            <p className="text-sm font-semibold" style={{ color: "var(--muted)" }}>
              {label}
            </p>
            <p className="text-2xl font-extrabold">{value}</p>
          </div>
        ))}
      </div>
      {error ? (
        <p role="alert" className="mb-4 font-semibold" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      ) : null}
      {data.disputes.length === 0 ? (
        <p className="eg-card p-8 text-center">
          {fr ? "Aucun litige pour le moment." : "No disputes yet."}
        </p>
      ) : null}
      <div className="space-y-4">
        {data.disputes.map((d: AdminDispute) => {
          const order = one(d.order);
          const active = ACTIVE.includes(d.status);
          return (
            <article key={d.id} className="eg-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-extrabold">
                  {order?.order_number} · {d.reason_code}
                </h2>
                <span
                  className="rounded-full px-3 py-1 text-xs font-extrabold"
                  style={{ background: "var(--ink)", color: "var(--gold-2)" }}
                >
                  {d.status}
                </span>
              </div>
              <p className="text-sm" style={{ color: "var(--muted)" }}>
                {order?.buyer_email} ·{" "}
                {order ? formatMoney(order.grand_total_minor, order.currency, locale) : ""} ·{" "}
                {new Date(d.created_at).toLocaleString(locale)} · {d.opened_by_role}
              </p>
              <ol className="mt-3 space-y-2 text-sm">
                {d.events
                  .slice()
                  .sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at))
                  .map((e) => (
                    <li key={e.id}>
                      <b>{e.actor_role}</b>{" "}
                      <span style={{ color: "var(--muted)" }}>
                        ({e.kind}, {new Date(e.created_at).toLocaleString(locale)})
                      </span>
                      <br />
                      {e.message}
                      {e.evidence_url ? (
                        <>
                          {" "}
                          ·{" "}
                          <a className="underline" href={e.evidence_url} rel="noopener noreferrer">
                            {e.evidence_url}
                          </a>
                        </>
                      ) : null}
                    </li>
                  ))}
              </ol>
              {d.resolution_note ? (
                <p
                  className="mt-3 rounded-xl p-3 text-sm font-semibold"
                  style={{ background: "var(--gold-soft)" }}
                >
                  {d.resolution_note}
                </p>
              ) : null}
              {active ? (
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <textarea
                      className="eg-input"
                      rows={2}
                      maxLength={4000}
                      placeholder={fr ? "Message aux parties" : "Message to the parties"}
                      value={message[d.id] ?? ""}
                      onChange={(e) => setMessage((m) => ({ ...m, [d.id]: e.target.value }))}
                    />
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          ["awaiting_seller", fr ? "Demander au vendeur" : "Ask seller"],
                          ["awaiting_buyer", fr ? "Demander à l’acheteur" : "Ask buyer"],
                          ["under_review", fr ? "Garder en examen" : "Keep under review"],
                        ] as const
                      ).map(([status, label]) => (
                        <button
                          key={status}
                          type="button"
                          disabled={busy !== null || !(message[d.id] ?? "").trim()}
                          onClick={() =>
                            void run(`m-${d.id}`, async () => {
                              await shopApi.postDispute(d.id, {
                                role: "admin",
                                message: message[d.id] ?? "",
                                newStatus: status,
                              });
                              setMessage((m) => ({ ...m, [d.id]: "" }));
                            })
                          }
                          className="eg-chip disabled:opacity-40"
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <textarea
                      className="eg-input"
                      rows={2}
                      minLength={20}
                      maxLength={2000}
                      placeholder={
                        fr
                          ? "Décision motivée (20 caractères minimum)"
                          : "Reasoned decision (20 characters minimum)"
                      }
                      value={note[d.id] ?? ""}
                      onChange={(e) => setNote((m) => ({ ...m, [d.id]: e.target.value }))}
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy !== null || (note[d.id] ?? "").trim().length < 20}
                        onClick={() => {
                          if (
                            window.confirm(
                              fr
                                ? "Rembourser l’acheteur ? Cette décision est définitive."
                                : "Refund the buyer? This decision is final.",
                            )
                          )
                            void run(`r-${d.id}`, () =>
                              shopApi.resolveDispute(d.id, "refund", note[d.id] ?? ""),
                            );
                        }}
                        className="eg-ink-btn inline-flex min-h-11 items-center gap-2 rounded-full px-5 disabled:opacity-40"
                      >
                        <Scale className="h-4 w-4" aria-hidden />
                        {fr ? "Rembourser l’acheteur" : "Refund buyer"}
                      </button>
                      <button
                        type="button"
                        disabled={busy !== null || (note[d.id] ?? "").trim().length < 20}
                        onClick={() => {
                          if (
                            window.confirm(
                              fr
                                ? "Libérer les fonds au vendeur ? Cette décision est définitive."
                                : "Release funds to the seller? This decision is final.",
                            )
                          )
                            void run(`l-${d.id}`, () =>
                              shopApi.resolveDispute(d.id, "release", note[d.id] ?? ""),
                            );
                        }}
                        className="eg-gold-btn inline-flex min-h-11 items-center rounded-full px-5 disabled:opacity-40"
                      >
                        {fr ? "Libérer au vendeur" : "Release to seller"}
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </div>
  );
}

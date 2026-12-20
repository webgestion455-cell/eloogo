import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, KeyRound, ShieldAlert, Timer } from "lucide-react";
import { describeError, shopApi, type ShopDispute } from "@/modules/shop/api";
import { useShop } from "@/modules/shop/shop-context";
import { statusLabel } from "@/modules/shop/status";

const COPY = {
  fr: {
    title: "Livraison et réception",
    code: "Code de livraison",
    codeHelp:
      "Donnez ce code au livreur uniquement quand vous avez reçu votre colis. Il ne sert qu’une fois.",
    codeOff:
      "Le code de livraison n’est pas encore activé : confirmez la réception avec le bouton.",
    confirm: "J’ai bien reçu ma commande",
    confirming: "Confirmation…",
    confirmNote:
      "Les fonds ne sont libérés au vendeur qu’après votre confirmation, ou après la période de contestation s’il n’y a aucun litige.",
    window: (date: string) =>
      `Livraison déclarée. Vous pouvez contester jusqu’au ${date}. Passé ce délai sans litige, la commande est considérée livrée.`,
    delivered: "Livraison confirmée.",
    report: "Signaler un problème",
    reasonLabel: "Motif",
    descLabel: "Décrivez le problème (10 caractères minimum)",
    send: "Envoyer le litige",
    reasons: {
      not_delivered: "Colis non livré",
      not_as_described: "Produit non conforme",
      damaged: "Produit endommagé",
      incomplete: "Commande incomplète",
      seller_non_compliance: "Vendeur ne respecte pas ses engagements",
      no_receipt_confirmation: "Livré mais jamais confirmé",
    } as Record<string, string>,
    dispute: "Litige",
    reply: "Votre message",
    replySend: "Envoyer",
    evidence: "Lien de preuve (https://…, facultatif)",
    heldNote:
      "Pendant un litige, les fonds restent bloqués jusqu’à la décision d’un administrateur.",
    status: {
      awaiting_seller: "En attente du vendeur",
      awaiting_buyer: "En attente de l’acheteur",
      under_review: "En cours d’examen",
      resolved_refund: "Résolu : remboursement",
      resolved_release: "Résolu : fonds libérés au vendeur",
    } as Record<string, string>,
  },
  en: {
    title: "Delivery and receipt",
    code: "Delivery code",
    codeHelp:
      "Give this code to the courier only once you have received your parcel. It works only once.",
    codeOff: "Delivery codes are not enabled yet: confirm receipt with the button.",
    confirm: "I received my order",
    confirming: "Confirming…",
    confirmNote:
      "Funds are only released to the seller after your confirmation, or after the contest period if there is no dispute.",
    window: (date: string) =>
      `Delivery declared. You can contest until ${date}. After that, with no dispute, the order is considered delivered.`,
    delivered: "Delivery confirmed.",
    report: "Report a problem",
    reasonLabel: "Reason",
    descLabel: "Describe the problem (10 characters minimum)",
    send: "Submit dispute",
    reasons: {
      not_delivered: "Parcel not delivered",
      not_as_described: "Item not as described",
      damaged: "Item damaged",
      incomplete: "Incomplete order",
      seller_non_compliance: "Seller not honouring commitments",
      no_receipt_confirmation: "Delivered but never confirmed",
    } as Record<string, string>,
    dispute: "Dispute",
    reply: "Your message",
    replySend: "Send",
    evidence: "Evidence link (https://…, optional)",
    heldNote: "During a dispute, funds stay on hold until an administrator decides.",
    status: {
      awaiting_seller: "Waiting for the seller",
      awaiting_buyer: "Waiting for the buyer",
      under_review: "Under review",
      resolved_refund: "Resolved: refund",
      resolved_release: "Resolved: funds released to the seller",
    } as Record<string, string>,
  },
} as const;

export function DeliveryPanel({
  orderNumber,
  stores,
}: {
  orderNumber: string;
  stores: Record<string, string>;
}) {
  const { lang } = useShop();
  const c = COPY[lang];
  const locale = lang === "fr" ? "fr-FR" : "en-US";
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["shop-delivery", orderNumber],
    queryFn: () => shopApi.delivery(orderNumber),
    retry: false,
    staleTime: 5_000,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const [reason, setReason] = useState("not_delivered");
  const [description, setDescription] = useState("");
  const [reply, setReply] = useState<Record<string, string>>({});
  const [evidence, setEvidence] = useState<Record<string, string>>({});

  if (query.isLoading || query.isError || !query.data) return null;
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["shop-delivery", orderNumber] });
    await queryClient.invalidateQueries({ queryKey: ["shop-order", orderNumber] });
  };
  const run = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key);
    setError(null);
    try {
      await action();
      await refresh();
    } catch (e) {
      setError(describeError(e, lang));
    } finally {
      setBusy(null);
    }
  };
  const relevant = query.data.sellerOrders.filter(
    (so) =>
      ["shipped", "in_transit", "delivered", "disputed"].includes(so.status) ||
      so.disputes.length > 0,
  );
  if (relevant.length === 0) return null;

  const submitDispute = (event: FormEvent, sellerOrderId: string) => {
    event.preventDefault();
    void run(`d-${sellerOrderId}`, async () => {
      await shopApi.openDispute({ orderNumber, sellerOrderId, reasonCode: reason, description });
      setReporting(null);
      setDescription("");
    });
  };

  return (
    <section className="mt-8" aria-labelledby="delivery-title">
      <h2 id="delivery-title" className="eg-display mb-3 text-2xl font-bold">
        {c.title}
      </h2>
      {relevant.map((so) => {
        const active = so.disputes.find((d: ShopDispute) =>
          ["awaiting_seller", "awaiting_buyer", "under_review"].includes(d.status),
        );
        const canAct = ["shipped", "in_transit"].includes(so.status) && !active;
        return (
          <div key={so.id} className="eg-card mb-4 space-y-4 p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold">{stores[so.id] ?? ""}</h3>
              <span className="text-sm font-bold" style={{ color: "var(--muted)" }}>
                {statusLabel(so.status, lang)}
              </span>
            </div>

            {so.status === "delivered" ? (
              <p className="flex items-center gap-2 font-bold" style={{ color: "var(--emerald)" }}>
                <CheckCircle2 className="h-5 w-5" aria-hidden />
                {c.delivered}
              </p>
            ) : null}

            {canAct && so.code ? (
              <div
                className="rounded-2xl p-4 text-center"
                style={{ background: "var(--gold-soft)" }}
              >
                <p className="flex items-center justify-center gap-2 text-sm font-bold">
                  <KeyRound className="h-4 w-4" aria-hidden />
                  {c.code}
                </p>
                <p
                  className="eg-display my-2 text-5xl font-bold tracking-[.25em]"
                  aria-label={so.code.split("").join(" ")}
                >
                  {so.code}
                </p>
                <p className="text-xs">{c.codeHelp}</p>
              </div>
            ) : null}
            {canAct && !so.code && !query.data.codeConfigured ? (
              <p className="text-sm" style={{ color: "var(--muted)" }}>
                {c.codeOff}
              </p>
            ) : null}

            {so.confirmation?.contest_until && !so.confirmation.finalized_at ? (
              <p
                className="flex items-start gap-2 rounded-2xl p-3 text-sm font-semibold"
                style={{ background: "#fff7e6" }}
              >
                <Timer className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                {c.window(new Date(so.confirmation.contest_until).toLocaleString(locale))}
              </p>
            ) : null}

            {canAct ? (
              <>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() =>
                    void run(`c-${so.id}`, () => shopApi.confirmReceipt(orderNumber, so.id))
                  }
                  className="eg-gold-btn flex min-h-14 w-full items-center justify-center rounded-full text-base"
                >
                  {busy === `c-${so.id}` ? c.confirming : c.confirm}
                </button>
                <p className="text-xs" style={{ color: "var(--muted)" }}>
                  {c.confirmNote}
                </p>
              </>
            ) : null}

            {["paid", "confirmed", "preparing", "shipped", "in_transit"].includes(so.status) &&
            !active ? (
              reporting === so.id ? (
                <form
                  onSubmit={(e) => submitDispute(e, so.id)}
                  className="space-y-3 rounded-2xl border p-4"
                  style={{ borderColor: "var(--line)" }}
                >
                  <label className="eg-label" htmlFor={`r-${so.id}`}>
                    {c.reasonLabel}
                  </label>
                  <select
                    id={`r-${so.id}`}
                    className="eg-input"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  >
                    {Object.entries(c.reasons).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <label className="eg-label" htmlFor={`t-${so.id}`}>
                    {c.descLabel}
                  </label>
                  <textarea
                    id={`t-${so.id}`}
                    className="eg-input"
                    rows={4}
                    required
                    minLength={10}
                    maxLength={2000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                  <button
                    type="submit"
                    disabled={busy !== null}
                    className="eg-ink-btn min-h-12 w-full rounded-full"
                  >
                    {c.send}
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setReporting(so.id)}
                  className="inline-flex min-h-12 items-center gap-2 rounded-full border px-5 text-sm font-bold"
                  style={{ borderColor: "var(--line)" }}
                >
                  <ShieldAlert className="h-4 w-4" aria-hidden />
                  {c.report}
                </button>
              )
            ) : null}

            {so.disputes.map((d: ShopDispute) => (
              <div
                key={d.id}
                className="rounded-2xl border p-4"
                style={{ borderColor: "var(--gold)" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <b>
                    {c.dispute} · {c.reasons[d.reason_code] ?? d.reason_code}
                  </b>
                  <span
                    className="rounded-full px-3 py-1 text-xs font-extrabold"
                    style={{ background: "var(--ink)", color: "var(--gold-2)" }}
                  >
                    {c.status[d.status] ?? d.status}
                  </span>
                </div>
                {["awaiting_seller", "awaiting_buyer", "under_review"].includes(d.status) ? (
                  <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
                    {c.heldNote}
                  </p>
                ) : null}
                <ol className="mt-3 space-y-2 text-sm">
                  {d.events
                    .slice()
                    .sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at))
                    .filter((e) => e.kind !== "status_change")
                    .map((e) => (
                      <li key={e.id}>
                        <b>{e.actor_role}</b> ·{" "}
                        <span style={{ color: "var(--muted)" }}>
                          {new Date(e.created_at).toLocaleString(locale)}
                        </span>
                        <br />
                        {e.message}
                        {e.evidence_url ? (
                          <>
                            {" "}
                            ·{" "}
                            <a
                              className="underline"
                              href={e.evidence_url}
                              rel="noopener noreferrer"
                            >
                              {e.evidence_url}
                            </a>
                          </>
                        ) : null}
                      </li>
                    ))}
                </ol>
                {d.resolution_note ? (
                  <p
                    className="mt-2 rounded-xl p-3 text-sm font-semibold"
                    style={{ background: "var(--gold-soft)" }}
                  >
                    {d.resolution_note}
                  </p>
                ) : null}
                {["awaiting_seller", "awaiting_buyer", "under_review"].includes(d.status) ? (
                  <form
                    className="mt-3 space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const message = reply[d.id] ?? "";
                      void run(`m-${d.id}`, async () => {
                        await shopApi.postDispute(d.id, {
                          role: "buyer",
                          orderNumber,
                          message,
                          ...(evidence[d.id] ? { evidenceUrl: evidence[d.id] } : {}),
                        });
                        setReply((r) => ({ ...r, [d.id]: "" }));
                      });
                    }}
                  >
                    <textarea
                      className="eg-input"
                      rows={2}
                      required
                      maxLength={4000}
                      aria-label={c.reply}
                      placeholder={c.reply}
                      value={reply[d.id] ?? ""}
                      onChange={(e) => setReply((r) => ({ ...r, [d.id]: e.target.value }))}
                    />
                    <input
                      className="eg-input"
                      type="url"
                      pattern="https://.*"
                      placeholder={c.evidence}
                      value={evidence[d.id] ?? ""}
                      onChange={(e) => setEvidence((r) => ({ ...r, [d.id]: e.target.value }))}
                    />
                    <button
                      type="submit"
                      disabled={busy !== null}
                      className="eg-ink-btn min-h-11 rounded-full px-6"
                    >
                      {c.replySend}
                    </button>
                  </form>
                ) : null}
              </div>
            ))}
          </div>
        );
      })}
      {error ? (
        <p role="alert" className="font-semibold" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      ) : null}
    </section>
  );
}

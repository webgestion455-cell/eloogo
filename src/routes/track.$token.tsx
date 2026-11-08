import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, Phone, Printer, ArrowLeft, Clock, ShieldCheck, MapPin, Store, Smartphone, LoaderCircle, MessageCircle, UserRound } from "lucide-react";
import { db } from "@/lib/db";
import { subscribeOrderPush, unsubscribeOrderPush, orderPushSubscriptionStatus, resumeOrderPayment, resolveOrderDestination, getManualOrderPaymentInstructions, verifyKkiapayOrder } from "@/lib/order-checkout.functions";
import { runKkiapayWidget } from "@/lib/kkiapay-widget.client";
import { formatMoney, t } from "@/lib/i18n";
import { LiveMap, distanceKm, type RouteInfo } from "@/components/LiveMap";
import { Button } from "@/components/ui/button";
import { ReceiptModal } from "@/components/receipts/ReceiptModal";
import { useServerFn } from "@tanstack/react-start";
import type { OfficialReceiptData } from "@/lib/pdf-export";

export const Route = createFileRoute("/track/$token")({
  head: () => ({
    meta: [
      { title: "Suivi de commande — ElooGo" },
      { name: "description", content: "Suivez votre commande et votre livraison en temps réel." },
      { property: "og:title", content: "Suivi de commande — ElooGo" },
      { property: "og:description", content: "Suivi en temps réel." },
      { name: "robots", content: "noindex" },
    ],
  }),
  ssr: false,
  component: Track,
});

type Tracking = {
  id: string;
  number: number;
  type: string;
  status: string;
  items: { name: string; qty: number; price?: number; image_url?: string | null; image?: string | null }[];
  total: number;
  currency: string;
  locale?: string;
  restaurant: string;
  slug: string;
  customer_name?: string;
  customer_phone?: string;
  payment_method?: string;
  payment_status?: string;
  payment_reference?: string;
  restaurant_phone?: string;
  dest_lat?: number;
  dest_lng?: number;
  delivery_address?: string;
  driver_name?: string;
  driver_phone?: string;
  driver_avatar_path?: string;
  driver_lat?: number;
  driver_lng?: number;
  driver_path: [number, number][];
  driver_updated_at?: string;
  created_at?: string;
};

const FLOW: Record<string, string[]> = {
  delivery: ["received", "preparing", "ready", "out_for_delivery", "delivered"],
  takeaway: ["received", "preparing", "ready", "completed"],
  dine_in: ["received", "preparing", "ready", "completed"],
};

function Track() {
  const { token } = Route.useParams();
  const [info, setInfo] = useState<RouteInfo | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMessage, setPushMessage] = useState("");
  const [clock, setClock] = useState(Date.now());
  const [etaSnapshot, setEtaSnapshot] = useState<{ minutes: number; startedAt: number } | null>(null);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const destinationAttempted = useRef<string | null>(null);
  const resumePayment = useServerFn(resumeOrderPayment);
  const resolveDestination = useServerFn(resolveOrderDestination);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["track", token],
    queryFn: async () => (await db.rpc("get_order_tracking", { p_token: token })).data as Tracking | null,
    refetchInterval: (q) =>
      ["delivered", "completed", "cancelled"].includes(q.state.data?.status ?? "") ? false : 5000,
  });
  const getManualInstructions = useServerFn(getManualOrderPaymentInstructions);
  const { data: manualPaymentInstructions } = useQuery({
    queryKey: ["track-manual-payment-instructions", token],
    queryFn: () => getManualInstructions({ data: { trackingToken: token } }),
    enabled: Boolean(data && data.payment_status === "unpaid" && ["mobile_money", "transfer"].includes(data.payment_method ?? "")),
    staleTime: 60_000,
  });

  useEffect(() => {
    if (data?.status !== "out_for_delivery" || info?.minutes == null) { setEtaSnapshot(null); return; }
    setEtaSnapshot({ minutes: info.minutes, startedAt: Date.now() });
  }, [info?.minutes, data?.status]);

  useEffect(() => {
    if (data?.status !== "out_for_delivery") return;
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [data?.status]);

  useEffect(() => {
    if (
      data?.type !== "delivery" ||
      !data.id ||
      (data.dest_lat != null && data.dest_lng != null) ||
      destinationAttempted.current === token
    ) return;
    destinationAttempted.current = token;
    void resolveDestination({ data: { orderId: data.id, trackingToken: token } })
      .then((result) => { if (result.ok) void refetch(); })
      .catch(() => { /* Address-based geocoding is best effort; manual map link remains available. */ });
  }, [data?.id, data?.type, data?.dest_lat, data?.dest_lng, token, resolveDestination, refetch]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        if (!( "serviceWorker" in navigator) || !( "PushManager" in window)) return;
        const registration = await navigator.serviceWorker.getRegistration("/");
        const subscription = await registration?.pushManager.getSubscription();
        if (!subscription || !alive) return;
        const status = await orderPushSubscriptionStatus({ data: { trackingToken: token, endpoint: subscription.endpoint } });
        if (alive) setPushEnabled(status.enabled);
      } catch {
        // Push enrollment is optional and must not block order tracking.
      }
    })();
    return () => { alive = false; };
  }, [token]);

  async function toggleOrderPush() {
    setPushBusy(true);
    setPushMessage("");
    try {
      if (pushEnabled) {
        const registration = await navigator.serviceWorker.getRegistration("/");
        const subscription = await registration?.pushManager.getSubscription();
        if (subscription) await unsubscribeOrderPush({ data: { trackingToken: token, endpoint: subscription.endpoint } });
        setPushEnabled(false);
        setPushMessage("Les alertes de cette commande sont désactivées sur cet appareil.");
        return;
      }
      if (!( "serviceWorker" in navigator) || !( "PushManager" in window) || !( "Notification" in window)) {
        throw new Error("Les notifications ne sont pas prises en charge par ce navigateur.");
      }
      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Autorisez les notifications dans les réglages du navigateur.");
      const registration = await navigator.serviceWorker.register("/eloogo-sw.js");
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        const supabaseUrl = import.meta.env["VITE_SUPABASE_URL"] || "";
        const publicKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] || "";
        if (!supabaseUrl || !publicKey) throw new Error("Configuration des notifications indisponible.");
        const response = await fetch(`${supabaseUrl}/functions/v1/eloogo-notification-dispatch?publicKey=1`, { headers: { apikey: publicKey } });
        if (!response.ok) throw new Error("Impossible de préparer les notifications. Réessayez.");
        const result = await response.json() as { publicKey?: string };
        if (!result.publicKey) throw new Error("La clé de notification est indisponible.");
        const padded = result.publicKey + "=".repeat((4 - result.publicKey.length % 4) % 4);
        const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
        const applicationServerKey = Uint8Array.from(raw, (char) => char.charCodeAt(0));
        subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      }
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) throw new Error("L'appareil a retourné une inscription de notification invalide.");
      await subscribeOrderPush({ data: { trackingToken: token, subscription: { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } } } });
      setPushEnabled(true);
      setPushMessage("Les alertes de cette commande sont activées sur cet appareil.");
    } catch (error) {
      setPushMessage(error instanceof Error ? error.message : "Impossible de modifier les notifications.");
    } finally {
      setPushBusy(false);
    }
  }

  if (isLoading)
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center text-muted-foreground animate-pulse">
        <Clock className="h-8 w-8 mb-3" />
        <p className="text-sm font-medium">Chargement des informations de suivi…</p>
      </div>
    );

  if (!data)
    return (
      <div className="mx-auto max-w-md p-10 text-center">
        <p className="text-lg font-bold text-foreground">Commande introuvable</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Ce lien de suivi est invalide ou la commande a été archivée.
        </p>
      </div>
    );

  const flow = FLOW[data.type] ?? FLOW.takeaway;
  const idx = flow.indexOf(data.status);
  const driver: [number, number] | null = data.driver_lat != null && data.driver_lng != null ? [data.driver_lat, data.driver_lng] : null;
  const dest: [number, number] | null = data.dest_lat != null && data.dest_lng != null ? [data.dest_lat, data.dest_lng] : null;
  const eta =
    info?.minutes ?? (driver && dest ? Math.max(1, Math.round((distanceKm(driver, dest) / 25) * 60)) : null);
  const km = info?.km ?? (driver && dest ? distanceKm(driver, dest) : null);
  const etaSeconds = etaSnapshot ? Math.max(0, Math.round(etaSnapshot.minutes * 60 - (clock - etaSnapshot.startedAt) / 1000)) : eta != null ? eta * 60 : null;
  const arrival = etaSeconds != null
    ? new Date(clock + etaSeconds * 1000).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
    : null;
  const driverAvatarUrl = data.driver_avatar_path ? db.storage.from("driver-avatars").getPublicUrl(data.driver_avatar_path).data.publicUrl : null;

  // Préparation des données pour le reçu officiel
  const receiptData: OfficialReceiptData = {
    type: "purchase",
    receiptNumber: `CMD-${data.number}`,
    date: new Date().toLocaleDateString("fr-FR"),
    tenantName: data.restaurant,
    tenantPhone: data.restaurant_phone,
    tenantCurrency: data.currency,
    customerName: data.customer_name || "Client",
    customerPhone: data.customer_phone,
    orderNumber: data.number,
    items: data.items.map((i) => ({
      label: i.name,
      qty: i.qty,
      unitPrice: i.price ?? (data.total / (data.items.length || 1)),
      total: (i.price ? i.price * i.qty : data.total),
    })),
    total: Number(data.total),
    amountPaid: data.payment_status === "paid" ? Number(data.total) : 0,
    balanceDue: Math.max(0, Number(data.total) - (data.payment_status === "paid" ? Number(data.total) : 0)),
    paymentStatus: data.payment_status,
    paymentMethod: data.payment_status === "paid"
      ? ({ cash: "Espèces", mobile_money: "Mobile Money", card: "Carte bancaire", transfer: "Virement" }[data.payment_method ?? ""] ?? "Paiement confirmé")
      : ({ cash: "Espèces — à régler", mobile_money: "Mobile Money — non confirmé", card: "Carte bancaire — non confirmé", transfer: "Virement — à confirmer" }[data.payment_method ?? ""] ?? "Paiement non confirmé"),
    transactionRef: data.payment_status === "paid" ? data.payment_reference ?? undefined : undefined,
    notes: data.delivery_address ? `Livraison à : ${data.delivery_address}` : undefined,
  };

  return (
    <div className="mx-auto min-h-screen max-w-2xl min-w-0 px-3 py-5 [writing-mode:horizontal-tb] [text-orientation:mixed] sm:px-6 sm:py-10 animate-rise">
      {/* Lien retour enseigne */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b pb-4">
        <Link
          to="/s/$slug"
          params={{ slug: data.slug }}
          className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-xs sm:text-sm font-semibold text-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="break-words [overflow-wrap:anywhere]">{data.restaurant}</span>
        </Link>
        <span className={`inline-flex max-w-full flex-wrap items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold leading-snug [overflow-wrap:anywhere] ${data.payment_status === "paid" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : data.payment_status === "cancelled" ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200"}`}>
          <ShieldCheck className="h-3.5 w-3.5" />
          {data.payment_status === "paid" ? "Paiement confirmé" : data.payment_status === "cancelled" ? "Paiement annulé" : data.payment_method === "cash" || data.payment_method === "transfer" ? "Paiement à régler" : "Paiement en attente de confirmation"}
        </span>
      </div>

      {/* Titre et statut */}
      <div className="mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Commande #{data.number}
          </h1>
          <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-muted-foreground">
            <span>{t(`type.${data.type}`)}</span>
            <span>·</span>
            <span className="font-semibold text-foreground">
              {data.status === "cancelled" ? (data.locale === "en" ? "Cancelled" : "Annulée") : t(`status.${data.status}`, data.locale ?? "fr")}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <Button onClick={() => setReceiptOpen(true)} variant="outline" size="sm" className="h-9 gap-2 text-xs font-semibold border-primary/20 hover:bg-primary/5 text-primary">
            <Printer className="h-4 w-4" />
            {data.payment_status === "paid" ? "Reçu officiel (PDF)" : "Récapitulatif (PDF)"}
          </Button>
          {["card", "mobile_money"].includes(data.payment_method ?? "") &&
            ["failed", "cancelled"].includes(data.payment_status ?? "") &&
            data.status !== "cancelled" && (
              <Button
                disabled={paymentBusy}
                size="sm"
                className="h-9 gap-2 text-xs font-semibold"
                onClick={async () => {
                  setPaymentBusy(true);
                  try {
                    const result = await resumePayment({ data: { trackingToken: token } });
                    if (result.status === "redirect") {
                      window.location.href = result.url;
                      return;
                    }
                    if (result.status === "kkiapay_widget") {
                      const transactionId = await runKkiapayWidget({
                        amount: result.amount,
                        key: result.publicKey,
                        orderId: result.order_id,
                        sandbox: result.sandbox,
                        country: result.country,
                        phone: String(data.customer_phone ?? ""),
                        name: String(data.customer_name ?? "Client"),
                        paymentMethod: data.payment_method === "card" ? "card" : "momo",
                      });
                      if (!transactionId) {
                        toast.message("Paiement non confirmé. La commande reste en vérification pour éviter tout double débit.");
                        await refetch();
                        return;
                      }
                      const verified = await verifyKkiapayOrder({
                        data: { orderId: result.order_id, trackingToken: token, transactionId },
                      });
                      if (verified.paymentStatus === "paid") {
                        toast.success("Paiement confirmé avec succès.");
                        await refetch();
                      } else if (verified.paymentStatus === "rejected") {
                        toast.error("KKiaPay a refusé le paiement. Une nouvelle tentative sera possible après vérification.");
                        await refetch();
                      } else {
                        toast.message("Paiement en cours de vérification.");
                      }
                      return;
                    }
                    if (result.status === "paid") {
                      await refetch();
                      return;
                    }
                    toast.error(result.status === "provider_unavailable"
                      ? "Ce moyen de paiement est temporairement indisponible. Contactez l'établissement pour choisir une autre solution."
                      : result.status === "cancelled"
                        ? "Cette commande a été annulée par l'établissement."
                        : "Le paiement ne peut pas être repris pour cette commande.");
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Impossible de relancer le paiement.");
                  } finally {
                    setPaymentBusy(false);
                  }
                }}
              >
                {paymentBusy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                Reprendre le paiement
              </Button>
            )}
        </div>
      </div>

      {manualPaymentInstructions && data.payment_status === "unpaid" && (
        <section className="mt-5 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" />
            <div className="min-w-0 flex-1">
              <h2 className="font-bold text-foreground">Coordonnées pour régler la commande</h2>
              <p className="mt-1 text-sm text-muted-foreground">Montant à régler : <strong className="text-foreground">{formatMoney(Number(data.total), data.currency, data.locale ?? "fr")}</strong></p>
              {manualPaymentInstructions.method === "mobile_money" ? (
                <div className="mt-3 space-y-1 text-sm">
                  {manualPaymentInstructions.operator && <p>Opérateur : {manualPaymentInstructions.operator}</p>}
                  <p>Numéro : <strong className="break-all">{manualPaymentInstructions.phone}</strong></p>
                  {manualPaymentInstructions.holder && <p>Titulaire : <strong>{manualPaymentInstructions.holder}</strong></p>}
                </div>
              ) : (
                <div className="mt-3 space-y-1 text-sm">
                  {manualPaymentInstructions.bankName && <p>Banque : {manualPaymentInstructions.bankName}</p>}
                  <p>Compte / IBAN : <strong className="break-all">{manualPaymentInstructions.account}</strong></p>
                  {manualPaymentInstructions.holder && <p>Titulaire : <strong>{manualPaymentInstructions.holder}</strong></p>}
                </div>
              )}
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Indiquez la commande #{data.number} en référence du paiement. Votre commande sera confirmée dès que l'établissement aura vérifié la réception des fonds.</p>
            </div>
          </div>
        </section>
      )}

      {/* Stepper horizontal / vertical responsive */}
      <div className="mt-6 rounded-2xl border bg-card p-4 sm:p-5 shadow-sm">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-4">
          Progression de votre commande
        </p>
        <ol className="grid grid-cols-1 sm:grid-cols-4 gap-3 sm:gap-2">
          {flow.map((s, i) => {
            const isDone = i < idx || (i === idx && i === flow.length - 1);
            const isCurrent = i === idx && i < flow.length - 1;
            return (
              <li
                key={s}
                className={`flex sm:flex-col items-center sm:items-start gap-3 sm:gap-2 p-2 sm:p-3 rounded-xl transition ${
                  isCurrent ? "bg-primary/10 border border-primary/20" : isDone ? "bg-muted/40" : "opacity-40"
                }`}
              >
                <span
                  className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold transition-all ${
                    isDone
                      ? "bg-emerald-600 text-white"
                      : isCurrent
                      ? "bg-primary text-primary-foreground ring-4 ring-primary/25 animate-pulse"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {isDone ? <Check className="h-4 w-4" /> : i + 1}
                </span>
                <span className="text-xs sm:text-xs font-semibold text-foreground truncate">
                  {t(`status.${s}`, data.locale ?? "fr")}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      {!["delivered", "completed", "cancelled"].includes(data.status) && (
        <section className="mt-5 flex flex-col gap-3 rounded-2xl border border-primary/20 bg-primary/[0.035] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Smartphone className="h-5 w-5" /></span>
            <div>
              <h3 className="font-semibold text-foreground">Recevoir les mises à jour sur ce téléphone</h3>
              <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted-foreground">Soyez averti lorsque votre commande change de statut, même lorsque cette page n'est pas ouverte. L'autorisation du navigateur est nécessaire.</p>
              {pushMessage && <p role="status" className="mt-2 text-xs text-muted-foreground">{pushMessage}</p>}
            </div>
          </div>
          <Button type="button" onClick={() => void toggleOrderPush()} disabled={pushBusy} variant={pushEnabled ? "outline" : "default"} className="shrink-0">
            {pushBusy ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : <Smartphone className="mr-2 h-4 w-4" />}
            {pushEnabled ? "Désactiver les alertes" : "Activer les alertes"}
          </Button>
        </section>
      )}

      {/* Section Carte & Livreur (si livraison) */}
      {data.type === "delivery" && (
        <section className="mt-6">
          <div className="relative overflow-hidden rounded-2xl border shadow-sm">
            {driver || dest ? (
              <LiveMap
                className="h-[50vh] min-h-[300px] w-full"
                driver={driver}
                dest={dest}
                path={data.driver_path}
                onRoute={setInfo}
              />
            ) : (
              <div className="grid h-56 place-items-center bg-card p-6 text-center text-xs text-muted-foreground">
                <p>La carte en direct s'activera dès la prise en charge par le coursier.</p>
              </div>
            )}

            {/* Badges temps d'arrivée et distance */}
            <div className="pointer-events-none absolute inset-x-3 top-3 z-[500] flex flex-wrap gap-2">
              {eta != null && data.status === "out_for_delivery" && (
                <div className="rounded-xl bg-foreground/95 px-3 py-2 text-background shadow-lg backdrop-blur">
                  <p className="text-[10px] uppercase tracking-wider opacity-75">Arrivée estimée</p>
                  <p className="text-xl font-bold tabular-nums">{etaSeconds != null ? Math.floor(etaSeconds / 60) + " min " + String(etaSeconds % 60).padStart(2, "0") + " s" : eta + " min"}</p>
                  {arrival && <p className="text-[10px] opacity-75">vers {arrival}</p>}
                </div>
              )}
              {km != null && (
                <div className="rounded-xl bg-background/95 px-3 py-2 shadow-lg backdrop-blur border">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Distance</p>
                  <p className="text-lg font-bold tabular-nums">
                    {km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`}
                  </p>
                </div>
              )}
            </div>

            {/* Infos Livreur */}
            {data.delivery_address && (
              <div className="border-t bg-card px-3 pt-3 sm:px-4">
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(data.delivery_address)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/5"
                >
                  <MapPin className="h-3.5 w-3.5" />Ouvrir l'adresse dans Google Maps
                </a>
              </div>
            )}
            <div className="flex min-w-0 flex-col gap-3 border-t bg-card p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full border border-primary/15 bg-primary/10 text-primary font-bold text-sm shadow-sm" aria-label="Profil du coursier">
                  {driverAvatarUrl ? <img src={driverAvatarUrl} alt={"Photo de " + (data.driver_name ?? "votre coursier")} loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" /> : (data.driver_name ?? "").trim() ? (data.driver_name ?? "").trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() : <UserRound className="h-5 w-5" />}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-semibold text-sm text-foreground">
                    {data.driver_name ?? "Coursier en cours d'attribution"}
                  </p>
                  <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-relaxed text-muted-foreground">
                    <span>{data.driver_name ? "Votre coursier" : "En attente d’attribution"}</span>
                    {data.driver_updated_at && (
                      <span className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 break-words text-xs leading-5">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                        <span>Position actualisée à {new Date(data.driver_updated_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
                      </span>
                    )}
                  </p>

                </div>
              </div>
              <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:shrink-0 sm:justify-end">
                {data.driver_phone ? (
                  <>
                    <a
                      href={`https://wa.me/${data.driver_phone.replace(/[^0-9]/g, "")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-emerald-600/25 bg-emerald-600/10 px-3 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-600/15 dark:text-emerald-300"
                      aria-label="Discuter avec le livreur sur WhatsApp"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>Discuter</span>
                    </a>
                    <a
                      href={`tel:${data.driver_phone}`}
                      className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-sm transition hover:opacity-90"
                      aria-label="Appeler le livreur"
                    >
                      <Phone className="h-4 w-4" />
                      <span>Appeler</span>
                    </a>
                  </>
                ) : (
                  <span className="max-w-52 text-right text-xs text-muted-foreground">
                    Les coordonnées du livreur apparaîtront dès qu’elles seront disponibles.
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Récapitulatif détaillé de la commande */}
      <section className="mt-6 rounded-2xl border bg-card p-4 sm:p-6 shadow-sm space-y-4">
        <h3 className="font-bold text-sm uppercase tracking-wider text-muted-foreground">
          Détail de vos articles
        </h3>
        <ul className="divide-y text-xs sm:text-sm">
          {data.items.map((i, k) => (
            <li key={k} className="flex min-w-0 items-center gap-3 py-3">
              {(i.image_url || i.image) ? <img src={i.image_url || i.image || ""} alt={i.name} loading="lazy" decoding="async" className="h-14 w-14 shrink-0 rounded-lg border object-cover" /> : <span aria-hidden="true" className="grid h-14 w-14 shrink-0 place-items-center rounded-lg border bg-muted text-[10px] text-muted-foreground">Article</span>}
              <span className="min-w-0 flex-1 break-words font-medium text-foreground [overflow-wrap:anywhere]">
                <span className="font-bold text-primary">{i.qty}×</span> {i.name}
              </span>
              {i.price != null && <span className="shrink-0 whitespace-nowrap text-right text-muted-foreground">{formatMoney(i.price * i.qty, data.currency)}</span>}
            </li>
          ))}
        </ul>

        <div className="border-t pt-3 flex items-center justify-between text-base font-bold text-foreground">
          <span>Montant Total</span>
          <span className="text-lg text-primary">{formatMoney(Number(data.total), data.currency)}</span>
        </div>

        {/* Coordonnées assistance restaurant */}
        {data.restaurant_phone && (
          <div className="pt-2 border-t flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">Une question sur votre commande ?</span>
            <a
              href={`tel:${data.restaurant_phone}`}
              className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
            >
              <Phone className="h-3.5 w-3.5" />
              Contacter {data.restaurant}
            </a>
          </div>
        )}
      </section>

      {/* Modale Reçu Officiel */}
      <ReceiptModal
        open={receiptOpen}
        onOpenChange={setReceiptOpen}
        data={receiptData}
      />

      <p className="mt-6 text-center text-xs text-muted-foreground">
        Conservez cette page pour suivre l'acheminement de votre commande en direct.
      </p>
    </div>
  );
}

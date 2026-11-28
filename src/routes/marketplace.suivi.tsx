import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { MarketplacePublicLayout } from "@/components/marketplace/MarketplaceLayouts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PackageCheck, Search, Truck, ShieldCheck, ArrowRight, Clock3 } from "lucide-react";

const GUEST_TRACKING_KEY = "eloogo_marketplace_guest_tracking";
const statusLabels: Record<string, string> = {
  pending: "En attente", confirmed: "Confirmée", processing: "En préparation",
  ready_to_ship: "Prête à expédier", shipped: "Expédiée", partially_shipped: "Partiellement expédiée",
  delivered: "Livrée", cancelled: "Annulée", disputed: "En litige",
  preparing: "Préparation", ready: "Prête", picked_up: "Prise en charge",
  in_transit: "En transit", out_for_delivery: "En cours de livraison",
  exception: "Incident transport", returned: "Retournée",
};
const paymentLabels: Record<string, string> = {
  pending: "En attente", awaiting_confirmation: "À vérifier",
  paid: "Paiement confirmé", failed: "Paiement non confirmé",
  refunded: "Remboursé", partially_refunded: "Partiellement remboursé",
};
const money = (amount: number, currency: string) =>
  new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Number(amount || 0)) + " " + currency;

export const Route = createFileRoute("/marketplace/suivi")({
  head: () => ({ meta: [{ title: "Suivi de commande — ElooGo Marketplace" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: GuestOrderTrackingPage,
});

function GuestOrderTrackingPage() {
  const [orderNumber, setOrderNumber] = useState("");
  const [token, setToken] = useState("");
  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    try {
      const saved = JSON.parse(localStorage.getItem(GUEST_TRACKING_KEY) || "null");
      if (saved?.order_number && typeof saved.token === "string" && saved.token.length >= 36) {
        const number = Number(saved.order_number);
        const secret = saved.token;
        setOrderNumber(String(number));
        setToken(secret);
        if (Number.isSafeInteger(number) && number > 0) {
          setLoading(true);
          void (supabase as any).rpc("marketplace_track_guest_order", {
            p_order_number: number,
            p_guest_token: secret,
          }).then(({ data, error: rpcError }: any) => {
            if (!active) return;
            if (rpcError) setError("Le suivi est momentanément indisponible. Vous pouvez réessayer.");
            else if (data) setOrder(data);
            else setError("La commande enregistrée sur cet appareil n’est plus accessible. Vérifiez le code privé.");
            setSearched(true);
          }).catch(() => {
            if (active) { setError("Le suivi est momentanément indisponible. Vous pouvez réessayer."); setSearched(true); }
          }).finally(() => { if (active) setLoading(false); });
        }
      }
    } catch { /* Ignore invalid local tracking data. */ }
    return () => { active = false; };
  }, []);

  async function track(event?: React.FormEvent) {
    event?.preventDefault();
    if (loading) return;
    const number = Number(orderNumber);
    if (!Number.isSafeInteger(number) || number <= 0 || token.trim().length < 36) {
      setError("Saisissez un numéro de commande et le code privé remis après l’achat.");
      setOrder(null); setSearched(true); return;
    }
    setLoading(true); setError(""); setSearched(true); setOrder(null);
    try {
      const { data, error: rpcError } = await (supabase as any).rpc("marketplace_track_guest_order", {
        p_order_number: number,
        p_guest_token: token.trim(),
      });
      if (rpcError) throw rpcError;
      if (!data) {
        setError("Commande introuvable ou code privé incorrect. Vérifiez les informations saisies.");
        return;
      }
      setOrder(data);
      try { localStorage.setItem(GUEST_TRACKING_KEY, JSON.stringify({ order_number: number, token: token.trim() })); }
      catch { /* Tracking remains available for this page session. */ }
    } catch {
      setError("Le suivi est momentanément indisponible. Réessayez dans quelques instants.");
    } finally { setLoading(false); }
  }

  return (
    <MarketplacePublicLayout>
      <main className="min-h-[70vh] bg-background px-4 py-10 pb-32 sm:px-6 sm:py-14 sm:pb-14">
        <div className="mx-auto max-w-3xl">
          <Link to="/marketplace" className="text-sm text-muted-foreground hover:text-foreground">← Retour à la Marketplace</Link>
          <div className="mt-7 text-center">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary"><PackageCheck className="h-7 w-7" /></div>
            <p className="mt-5 text-[11px] font-semibold uppercase tracking-[.2em] text-primary">ElooGo Marketplace</p>
            <h1 className="mt-2 font-display text-3xl font-medium tracking-tight sm:text-4xl">Suivez votre commande</h1>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-muted-foreground">Consultez l’avancement de chaque boutique, le statut du paiement et les informations d’expédition, sans créer de compte.</p>
          </div>

          <form onSubmit={track} className="mt-8 rounded-3xl border bg-card p-5 shadow-soft sm:p-7">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label htmlFor="guest-order-number">Numéro de commande</Label><Input id="guest-order-number" inputMode="numeric" autoComplete="off" required value={orderNumber} onChange={e => setOrderNumber(e.target.value.replace(/[^0-9]/g, ""))} placeholder="Ex. 10425" /></div>
              <div className="space-y-2"><Label htmlFor="guest-order-token">Code privé de suivi</Label><Input id="guest-order-token" autoComplete="off" required minLength={36} maxLength={120} value={token} onChange={e => setToken(e.target.value)} placeholder="Code reçu après la commande" /></div>
            </div>
            <div className="sticky bottom-20 z-20 -mx-2 bg-background/90 px-2 py-3 backdrop-blur sm:static sm:mx-0 sm:bg-transparent sm:p-0">
              <Button type="submit" disabled={loading} className="h-11 w-full rounded-full sm:mt-5 sm:w-auto"><Search className="mr-2 h-4 w-4" />{loading ? "Recherche…" : "Consulter ma commande"}</Button>
            </div>
            <p className="mt-3 flex items-start gap-2 text-xs leading-5 text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />Le code privé protège l’accès à votre suivi. Les coordonnées personnelles et l’adresse de livraison ne sont jamais affichées sur cette page publique.</p>
            {error && <p role="alert" className="mt-4 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
          </form>

          {order && <section className="mt-7 space-y-5" aria-live="polite">
            <div className="rounded-3xl border bg-card p-5 sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-xs font-semibold uppercase tracking-wide text-primary">Commande #{order.order_number}</p><h2 className="mt-2 text-2xl font-semibold">{statusLabels[order.status] ?? order.status}</h2><p className="mt-1 text-xs text-muted-foreground">Passée le {new Date(order.created_at).toLocaleString("fr-FR")}</p></div>
                <span className="rounded-full border bg-muted/50 px-3 py-1.5 text-xs font-medium">{paymentLabels[order.payment_status] ?? order.payment_status}</span>
              </div>
              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl bg-muted/50 p-4"><p className="text-xs text-muted-foreground">Articles</p><p className="mt-1 text-lg font-semibold">{money(order.subtotal, order.currency)}</p></div>
                <div className="rounded-2xl bg-muted/50 p-4"><p className="text-xs text-muted-foreground">Livraison</p><p className="mt-1 text-lg font-semibold">{money(order.shipping_total, order.currency)}</p></div>
                <div className="rounded-2xl bg-primary/5 p-4"><p className="text-xs text-muted-foreground">Total</p><p className="mt-1 text-lg font-semibold text-primary">{money(order.total, order.currency)}</p></div>
              </div>
              <p className="mt-4 text-xs text-muted-foreground">Paiement : {order.payment_method === "cash_on_delivery" ? "À la livraison" : order.payment_method === "fedapay" ? "FedaPay" : "Selon le mode choisi"} · {paymentLabels[order.payment_status] ?? order.payment_status}</p>
            </div>

            {(order.seller_orders ?? []).map((seller: any) => (
              <article key={seller.order_number} className="rounded-3xl border bg-card p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Expédition boutique</p><h3 className="mt-1 font-semibold">Sous-commande #{seller.order_number}</h3></div><span className="rounded-full bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">{statusLabels[seller.status] ?? seller.status}</span></div>
                <div className="mt-4 space-y-3">{(seller.items ?? []).map((item: any, i: number) => <div key={i} className="flex items-center gap-3">{item.image ? <img src={item.image} alt="" className="h-12 w-12 rounded-xl bg-muted object-cover" /> : <div className="grid h-12 w-12 place-items-center rounded-xl bg-muted"><PackageCheck className="h-5 w-5 text-muted-foreground" /></div>}<div className="min-w-0 flex-1"><p className="line-clamp-2 text-sm font-medium">{item.title}</p><p className="text-xs text-muted-foreground">Quantité : {item.quantity}</p></div></div>)}</div>
                {seller.shipment ? <div className="mt-5 rounded-2xl border bg-muted/30 p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold"><Truck className="h-4 w-4 text-primary" />Suivi de l’expédition</div>
                  <p className="mt-2 text-sm">{statusLabels[seller.shipment.status] ?? seller.shipment.status}</p>
                  {seller.shipment.carrier && <p className="mt-1 text-xs text-muted-foreground">Transporteur : {seller.shipment.carrier}</p>}
                  {seller.shipment.tracking_number && <p className="mt-1 text-xs text-muted-foreground">Numéro de suivi : {seller.shipment.tracking_number}</p>}
                  {seller.shipment.estimated_delivery_at && <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5" />Livraison estimée : {new Date(seller.shipment.estimated_delivery_at).toLocaleDateString("fr-FR")}</p>}
                  {seller.shipment.tracking_url && <a href={seller.shipment.tracking_url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-primary underline">Suivre chez le transporteur <ArrowRight className="h-4 w-4" /></a>}
                  {seller.shipment.delivered_at && <p className="mt-2 text-xs text-emerald-700">Livrée le {new Date(seller.shipment.delivered_at).toLocaleDateString("fr-FR")}</p>}
                </div> : <p className="mt-4 rounded-xl bg-muted/40 p-3 text-xs text-muted-foreground">Les informations d’expédition seront affichées dès que la boutique aura préparé le colis.</p>}
              </article>
            ))}
          </section>}

          {searched && !order && !error && <p className="mt-6 text-center text-sm text-muted-foreground">Aucune commande correspondante.</p>}
          <div className="mt-8 text-center"><Link to="/marketplace" className="text-sm font-semibold text-primary hover:underline">Découvrir les produits ElooGo</Link></div>
        </div>
      </main>
    </MarketplacePublicLayout>
  );
}

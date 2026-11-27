import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { MarketplaceHeader, MarketplaceFooter } from "@/components/marketplace/MarketplaceChrome";
import { useEffect, useState } from "react";
import { CheckCircle2, PackageCheck, ShieldCheck, ShoppingBag, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

const marketplaceStatus = (s: string) => ({
  pending: "En attente", confirmed: "Confirmée", processing: "En préparation",
  ready_to_ship: "Prête à expédier", shipped: "Expédiée", delivered: "Livrée",
  cancelled: "Annulée", disputed: "En litige",
} as Record<string, string>)[s] ?? s;

export const Route = createFileRoute("/marketplace/commande/$orderId")({ component: MarketplaceOrderPage });

function MarketplaceOrderPage() {
  const { orderId } = Route.useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<"mobile_money" | "manual_transfer">("mobile_money");
  const [reference, setReference] = useState("");
  const [proofUrl, setProofUrl] = useState("");

  async function load() {
    setLoading(true);
    const { data, error } = await (supabase as any).from("marketplace_orders")
      .select("id,order_number,total,currency,status,payment_status,payment_method,payment_reference,payment_proof_url,created_at,marketplace_seller_orders(id,order_number,status,subtotal,shipping_fee,marketplace_shipments(carrier,tracking_number,tracking_url,status,estimated_delivery_at,events))")
      .eq("id", orderId).maybeSingle();
    setOrder(error ? null : data);
    if (data?.payment_method === "manual_transfer" || data?.payment_method === "mobile_money") setMethod(data.payment_method);
    setReference(data?.payment_reference ?? "");
    setProofUrl(data?.payment_proof_url ?? "");
    setLoading(false);
  }

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data } = await supabase.auth.getUser();
      if (!active) return;
      if (!data.user) {
        await navigate({ to: "/auth", search: { mode: "signin", next: `/marketplace/commande/${orderId}` } });
        return;
      }
      await load();
    })();
    return () => { active = false; };
  }, [orderId, navigate]);

  async function submitPayment(e: React.FormEvent) {
    e.preventDefault();
    if (reference.trim().length < 4) {
      toast.error("Renseignez la référence de transaction.");
      return;
    }
    if (proofUrl.trim() && !proofUrl.trim().startsWith("https://")) {
      toast.error("Le lien de preuve doit commencer par https://.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await (supabase as any).rpc("marketplace_submit_manual_payment", {
        p_order: orderId, p_method: method, p_reference: reference.trim(),
        p_proof_url: proofUrl.trim() || null,
      });
      if (error) throw error;
      toast.success("Déclaration envoyée. Le paiement sera vérifié manuellement par ElooGo.");
      await load();
    } catch {
      toast.error("Impossible d’enregistrer la déclaration. Vérifiez la commande et réessayez.");
    } finally {
      setBusy(false);
    }
  }

  const manualPayment = order?.payment_method === "manual_transfer" || order?.payment_method === "mobile_money";
  const awaiting = order?.payment_status === "awaiting_confirmation";

  return <main className="marketplace-shell  min-h-screen bg-background px-4 py-12 text-foreground"><MarketplaceHeader />
    <div className="mx-auto max-w-2xl rounded-3xl border bg-card p-6 shadow-soft sm:p-10">
      {loading ? <p className="py-12 text-center text-sm text-muted-foreground">Chargement de votre commande…</p> : !order ? <>
        <PackageCheck className="mx-auto h-12 w-12 text-muted-foreground" />
        <h1 className="mt-4 text-center text-2xl font-semibold">Commande introuvable</h1>
      </> : <>
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-primary/10 text-primary"><CheckCircle2 className="h-8 w-8" /></div>
        <p className="mt-5 text-center text-sm font-medium text-primary">Commande enregistrée</p>
        <h1 className="mt-2 text-center text-3xl font-semibold">Merci pour votre achat !</h1>
        <p className="mt-3 text-center text-sm text-muted-foreground">Votre commande <strong>#{order.order_number}</strong> a été transmise à {order.marketplace_seller_orders?.length ?? 0} boutique(s). Chaque vendeur vous confirmera la préparation et la livraison.</p>
        <div className="mt-7 rounded-2xl bg-muted/50 p-5">
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">Total</span><strong>{new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Number(order.total))} {order.currency}</strong></div>
          <div className="mt-3 flex justify-between text-sm"><span className="text-muted-foreground">Mode de paiement</span><span>{order.payment_method === "cash_on_delivery" ? "À la livraison" : order.payment_method === "mobile_money" ? "Mobile Money manuel" : order.payment_method === "manual_transfer" ? "Virement manuel" : "À confirmer"}</span></div>
          <div className="mt-3 flex justify-between text-sm"><span className="text-muted-foreground">Paiement</span><strong>{order.payment_status === "paid" ? "Reçu et vérifié" : awaiting ? "En attente de vérification" : order.payment_status === "failed" ? "Non confirmé" : "En attente"}</strong></div>
          <div className="mt-3 flex justify-between text-sm"><span className="text-muted-foreground">Commande</span><span>{marketplaceStatus(order.status)}</span></div>
          {order.marketplace_seller_orders?.map((s: any) => <div key={s.id} className="mt-4 border-t pt-3 text-sm">
            <div className="flex justify-between"><span>Commande boutique #{s.order_number}</span><span>{marketplaceStatus(s.status)}</span></div>
            {s.marketplace_shipments?.[0]?.tracking_number && <p className="mt-2 text-xs text-muted-foreground">Suivi : {s.marketplace_shipments[0].carrier} · {s.marketplace_shipments[0].tracking_number} {s.marketplace_shipments[0].tracking_url && <a href={s.marketplace_shipments[0].tracking_url} target="_blank" rel="noreferrer" className="ml-1 text-primary underline">Suivre le colis</a>}</p>}
          </div>)}
        </div>

        {order.payment_status !== "paid" && order.status !== "cancelled" && <section className="mt-7 rounded-2xl border p-5">
          <h2 className="font-semibold">Déclarer votre paiement manuel</h2>
          {awaiting ? <p className="mt-2 text-sm text-muted-foreground">Votre déclaration a été reçue. L’équipe financière ElooGo doit vérifier le paiement avant de le marquer comme reçu.</p> : <p className="mt-2 text-sm text-muted-foreground">Après avoir effectué le règlement par les coordonnées officielles qui vous ont été communiquées, renseignez la référence de transaction. Aucune confirmation automatique n’est effectuée.</p>}
          {!awaiting && <form onSubmit={submitPayment} className="mt-4 space-y-4">
            <div className="space-y-1.5"><Label>Mode de paiement</Label><select value={method} onChange={e => setMethod(e.target.value as any)} className="h-11 w-full rounded-xl border bg-background px-3 text-sm"><option value="mobile_money">Mobile Money</option><option value="manual_transfer">Virement bancaire</option></select></div>
            <div className="space-y-1.5"><Label>Référence de transaction</Label><Input required minLength={4} maxLength={120} value={reference} onChange={e => setReference(e.target.value)} placeholder="Ex. référence affichée après le transfert" /></div>
            <div className="space-y-1.5"><Label>Lien HTTPS vers la preuve (facultatif)</Label><Input type="url" value={proofUrl} onChange={e => setProofUrl(e.target.value)} placeholder="https://…" /></div>
            <Button type="submit" disabled={busy} className="w-full rounded-full">{busy ? "Envoi…" : "Soumettre pour vérification manuelle"}</Button>
          </form>}
          <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />Le statut « payé » ne sera attribué qu’après contrôle humain par l’équipe financière.</p>
        </section>}
        {order.payment_method === "cash_on_delivery" && <p className="mt-5 rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">Vous pouvez conserver le paiement à la livraison ou déclarer un paiement manuel à l’aide du formulaire ci-dessus.</p>}
        {order.payment_reference && <p className="mt-3 text-xs text-muted-foreground">Référence déclarée : {order.payment_reference}</p>}
        {order.payment_proof_url && <a href={order.payment_proof_url} target="_blank" rel="noreferrer" className="mt-2 block text-xs text-primary underline">Consulter la preuve de paiement</a>}
        <div className="mt-7 text-center"><Button asChild className="rounded-full"><Link to="/marketplace">Continuer mes achats</Link></Button></div>
      </>}
    </div>
  <MarketplaceFooter /></main>;
}

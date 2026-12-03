import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { MarketplaceHeader, MarketplaceFooter } from "@/components/marketplace/MarketplaceChrome";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { createMarketplaceFedaPayCheckout } from "@/lib/payments.functions";
import { BadgeCheck, CheckCircle2, PackageCheck, ShieldCheck, ShoppingBag, Star, Truck } from "lucide-react";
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

export const Route = createFileRoute("/marketplace/commande/$orderId")({ head: () => ({ meta: [{ title: "Suivi de commande — ElooGo Marketplace" }, { name: "robots", content: "noindex" }] }), component: MarketplaceOrderPage });

function OrderItemReview({ sellerOrderId, item, existing, delivered, onSubmitted }: {
  sellerOrderId: string; item: any; existing: any; delivered: boolean; onSubmitted: () => Promise<void>;
}) {
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!rating || rating < 1 || rating > 5) return;
    setBusy(true);
    try {
      const { error } = await (supabase as any).rpc("marketplace_submit_review", {
        p_seller_order: sellerOrderId,
        p_product: item.product_id,
        p_rating: rating,
        p_title: title.trim() || null,
        p_body: body.trim() || null,
      });
      if (error) throw error;
      toast.success("Votre avis vérifié a été publié.");
      await onSubmitted();
    } catch (error) {
      const message = String((error as any)?.message ?? "");
      toast.error(message.includes("verified_purchase_required") ? "L’avis sera disponible après livraison confirmée." : "Impossible de publier votre avis. Vérifiez si vous l’avez déjà envoyé.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 rounded-xl border bg-background p-3">
      <div className="flex items-center gap-3">
        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-muted">{item.product_image?.startsWith("https://") ? <img src={item.product_image} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center"><ShoppingBag className="h-5 w-5 text-muted-foreground" /></div>}</div>
        <div className="min-w-0 flex-1"><p className="line-clamp-2 text-sm font-medium">{item.product_title}</p><p className="mt-1 text-xs text-muted-foreground">Quantité : {item.quantity}</p></div>
      </div>
      {existing ? (
        <div className="mt-3 border-t pt-3">
          <div className="flex items-center gap-1 text-amber-600">{Array.from({ length: 5 }, (_, index) => <Star key={index} className="h-4 w-4" fill={index < Number(existing.rating) ? "currentColor" : "none"} />)}<span className="ml-1 text-xs text-muted-foreground">Votre avis publié</span></div>
          {existing.title && <p className="mt-2 text-sm font-semibold">{existing.title}</p>}
          {existing.body && <p className="mt-1 text-sm leading-6 text-muted-foreground">{existing.body}</p>}
        </div>
      ) : delivered ? (
        <form onSubmit={submit} className="mt-3 space-y-3 border-t pt-3">
          <div><Label>Votre note</Label><div className="mt-2 flex gap-1" role="group" aria-label="Choisir une note de 1 à 5">{Array.from({ length: 5 }, (_, index) => <button key={index} type="button" aria-label={String(index + 1) + " sur 5"} aria-pressed={rating === index + 1} onClick={() => setRating(index + 1)} className="rounded-md p-1 text-amber-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"><Star className="h-6 w-6" fill={index < rating ? "currentColor" : "none"} /></button>)}</div></div>
          <div><Label htmlFor={"review-title-" + item.product_id}>Titre (facultatif)</Label><Input id={"review-title-" + item.product_id} maxLength={100} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="En quelques mots" /></div>
          <div><Label htmlFor={"review-body-" + item.product_id}>Votre expérience (facultatif)</Label><textarea id={"review-body-" + item.product_id} maxLength={1500} rows={3} value={body} onChange={(event) => setBody(event.target.value)} placeholder="Décrivez votre expérience avec ce produit…" className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" /></div>
          <Button type="submit" disabled={busy} className="min-h-10 rounded-full">{busy ? "Publication…" : "Publier mon avis vérifié"}</Button>
        </form>
      ) : <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">Vous pourrez évaluer ce produit après confirmation de sa livraison.</p>}
    </div>
  );
}

function MarketplaceOrderPage() {
  const { orderId } = Route.useParams();
  const navigate = useNavigate();
  const startFedaPay = useServerFn(createMarketplaceFedaPayCheckout);
  const [payPhone, setPayPhone] = useState("");
  const [payCountry, setPayCountry] = useState("Bénin");
  const [order, setOrder] = useState<any>(null);
  const [reviews, setReviews] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<"mobile_money" | "manual_transfer">("mobile_money");
  const [reference, setReference] = useState("");
  const [proofUrl, setProofUrl] = useState("");

  async function load() {
    setLoading(true);
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) { setOrder(null); setLoading(false); return; }
    const { data, error } = await (supabase as any).from("marketplace_orders")
      .select("id,order_number,subtotal,shipping_total,discount_total,total,currency,status,payment_status,payment_method,payment_reference,payment_proof_url,buyer_name,buyer_phone,buyer_email,shipping_address,created_at,marketplace_seller_orders(id,order_number,status,subtotal,shipping_fee,marketplace_shipments(carrier,tracking_number,tracking_url,status,estimated_delivery_at,events),marketplace_order_items(product_id,product_title,product_image,quantity,unit_price))")
      .eq("id", orderId).maybeSingle();
    setOrder(error ? null : data);
    if (data) { setPayPhone(data.buyer_phone ?? ""); setPayCountry(data.shipping_address?.country ?? "Bénin"); }
    if (data?.payment_method === "manual_transfer" || data?.payment_method === "mobile_money") setMethod(data.payment_method);
    setReference(data?.payment_reference ?? "");
    setProofUrl(data?.payment_proof_url ?? "");
    const sellerOrderIds = (data?.marketplace_seller_orders ?? []).map((sellerOrder: any) => sellerOrder.id);
    if (sellerOrderIds.length) {
      const { data: reviewRows } = await (supabase as any).from("marketplace_reviews")
        .select("id,seller_order_id,product_id,rating,title,body,created_at")
        .eq("buyer_user_id", auth.user.id)
        .in("seller_order_id", sellerOrderIds);
      setReviews(reviewRows ?? []);
    } else setReviews([]);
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

  async function retryFedaPay() {
    if (payPhone.trim().length < 8) { toast.error("Renseignez un numéro de téléphone valide."); return; }
    setBusy(true);
    try {
      const payment = await startFedaPay({ data: { orderId, phone: payPhone.trim(), country: payCountry, email: order?.buyer_email || undefined } });
      if (payment.status !== "redirect" || !payment.url) throw new Error("payment_provider_error");
      window.location.assign(payment.url);
    } catch (error) {
      const message = String((error as any)?.message ?? "");
      toast.error(message.includes("payment_phone_required") ? "Vérifiez le numéro et le pays." : message.includes("payment_not_configured") ? "FedaPay est momentanément indisponible." : "Impossible d’ouvrir le paiement. Réessayez.");
    } finally { setBusy(false); }
  }

  async function submitPayment(e: React.FormEvent) {
    e.preventDefault();
    if (reference.trim().length < 4) { toast.error("Renseignez la référence de transaction."); return; }
    if (proofUrl.trim() && !proofUrl.trim().startsWith("https://")) { toast.error("Le lien de preuve doit commencer par https://."); return; }
    setBusy(true);
    try {
      const { error } = await (supabase as any).rpc("marketplace_submit_manual_payment", {
        p_order: orderId, p_method: method, p_reference: reference.trim(), p_proof_url: proofUrl.trim() || null,
      });
      if (error) throw error;
      toast.success("Déclaration envoyée. Le paiement sera vérifié manuellement par ElooGo.");
      await load();
    } catch {
      toast.error("Impossible d’enregistrer la déclaration. Vérifiez la commande et réessayez.");
    } finally { setBusy(false); }
  }

  const manualPayment = order?.payment_method === "manual_transfer" || order?.payment_method === "mobile_money";
  const awaiting = order?.payment_status === "awaiting_confirmation";

  return (
    <main className="marketplace-shell min-h-screen bg-background text-foreground">
      <MarketplaceHeader />
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        {loading ? <div className="mx-auto max-w-2xl animate-pulse rounded-3xl border bg-card p-8"><div className="mx-auto h-14 w-14 rounded-2xl bg-muted" /><div className="mx-auto mt-5 h-5 w-1/3 rounded bg-muted" /><div className="mx-auto mt-3 h-8 w-2/3 rounded bg-muted" /><div className="mt-8 h-36 rounded-2xl bg-muted" /></div> : !order ? (
          <section className="mx-auto max-w-xl rounded-3xl border bg-card px-6 py-14 text-center">
            <PackageCheck className="mx-auto h-12 w-12 text-muted-foreground" />
            <h1 className="mt-4 text-2xl font-semibold">Commande introuvable</h1>
            <p className="mt-2 text-sm text-muted-foreground">Cette commande n’existe pas ou n’est pas accessible depuis ce compte.</p>
            <Button asChild className="mt-6 rounded-full"><Link to="/marketplace/compte">Voir mon compte</Link></Button>
          </section>
        ) : (
          <div className="rounded-3xl border bg-card p-5 shadow-soft sm:p-9">
            <style>{`@media print { body * { visibility: hidden !important; } .marketplace-print-only, .marketplace-print-only * { visibility: visible !important; } .marketplace-print-only { display: block !important; position: absolute !important; inset: 0 !important; width: 100% !important; padding: 28px !important; background: #fff !important; color: #111 !important; } }`}</style>
            <section className="marketplace-print-only hidden" aria-label="Reçu de commande ElooGo">
              <div style={{fontFamily:"Georgia,serif",color:"#17263d"}}>
                <div style={{display:"flex",justifyContent:"space-between",borderBottom:"2px solid #17263d",paddingBottom:"18px"}}>
                  <div><h1 style={{fontSize:"26px",fontWeight:700}}>ElooGo Marketplace</h1><p style={{fontSize:"12px",marginTop:"4px"}}>Reçu de commande · Document commercial, non fiscal</p></div>
                  <div style={{textAlign:"right",fontSize:"12px"}}><strong>Référence #{order.order_number}</strong><p>{new Date(order.created_at).toLocaleString("fr-FR")}</p></div>
                </div>
                <h2 style={{fontSize:"18px",marginTop:"22px"}}>Acheteur</h2>
                <p style={{fontSize:"13px"}}>{order.buyer_name ?? "Acheteur"} · {order.buyer_phone ?? ""} · {order.buyer_email ?? ""}</p>
                <p style={{fontSize:"13px"}}>{[order.shipping_address?.address,order.shipping_address?.city,order.shipping_address?.region,order.shipping_address?.country].filter(Boolean).join(", ")}</p>
                <table style={{width:"100%",borderCollapse:"collapse",marginTop:"22px",fontSize:"12px"}}><thead><tr><th style={{textAlign:"left",borderBottom:"1px solid #bbb",padding:"8px"}}>Article</th><th style={{textAlign:"right",borderBottom:"1px solid #bbb",padding:"8px"}}>Qté</th><th style={{textAlign:"right",borderBottom:"1px solid #bbb",padding:"8px"}}>Prix unitaire</th><th style={{textAlign:"right",borderBottom:"1px solid #bbb",padding:"8px"}}>Sous-total</th></tr></thead><tbody>{(order.marketplace_seller_orders??[]).flatMap((sellerOrder:any)=>(sellerOrder.marketplace_order_items??[]).map((item:any)=><tr key={item.id}><td style={{borderBottom:"1px solid #ddd",padding:"8px"}}>{item.product_title}</td><td style={{textAlign:"right",borderBottom:"1px solid #ddd",padding:"8px"}}>{item.quantity}</td><td style={{textAlign:"right",borderBottom:"1px solid #ddd",padding:"8px"}}>{Number(item.unit_price).toLocaleString("fr-FR")} {order.currency}</td><td style={{textAlign:"right",borderBottom:"1px solid #ddd",padding:"8px"}}>{(Number(item.unit_price)*Number(item.quantity)).toLocaleString("fr-FR")} {order.currency}</td></tr>))}</tbody></table>
                <div style={{marginTop:"18px",marginLeft:"auto",maxWidth:"300px",fontSize:"13px"}}><p style={{display:"flex",justifyContent:"space-between"}}><span>Sous-total</span><strong>{Number(order.subtotal??0).toLocaleString("fr-FR")} {order.currency}</strong></p><p style={{display:"flex",justifyContent:"space-between",marginTop:"6px"}}><span>Livraison</span><strong>{Number(order.shipping_total??0).toLocaleString("fr-FR")} {order.currency}</strong></p><p style={{display:"flex",justifyContent:"space-between",marginTop:"6px"}}><span>Remise</span><strong>{Number(order.discount_total??0).toLocaleString("fr-FR")} {order.currency}</strong></p><p style={{display:"flex",justifyContent:"space-between",borderTop:"2px solid #17263d",paddingTop:"10px",marginTop:"10px",fontSize:"17px"}}><strong>Total</strong><strong>{Number(order.total).toLocaleString("fr-FR")} {order.currency}</strong></p></div>
                <p style={{fontSize:"12px",marginTop:"18px"}}>Paiement : {order.payment_status==="paid"?"Paiement vérifié":order.payment_status==="refunded"?"Remboursé":order.payment_status==="awaiting_confirmation"?"En attente de vérification":"En attente"} · Statut : {marketplaceStatus(order.status)}</p>
                <p style={{fontSize:"11px",marginTop:"30px",borderTop:"1px solid #ddd",paddingTop:"12px"}}>Ce document est un reçu récapitulatif de commande et ne constitue pas une facture fiscale.</p>
              </div>
            </section>
            <div className="mb-5 flex justify-end print:hidden"><Button type="button" variant="outline" className="rounded-full" onClick={()=>window.print()}>Télécharger / imprimer le reçu PDF</Button></div>
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-primary/10 text-primary"><CheckCircle2 className="h-8 w-8" /></div>
            <p className="mt-5 text-center text-sm font-medium text-primary">Commande enregistrée</p>
            <h1 className="mt-2 text-center text-3xl font-semibold">Merci pour votre achat !</h1>
            <p className="mt-3 text-center text-sm leading-6 text-muted-foreground">Votre commande <strong>#{order.order_number}</strong> a été transmise à {order.marketplace_seller_orders?.length ?? 0} boutique(s). Chaque vendeur vous confirmera la préparation et la livraison.</p>

            <div className="mt-7 rounded-2xl bg-muted/50 p-4 sm:p-5">
              <div className="flex justify-between text-sm"><span className="text-muted-foreground">Total</span><strong>{new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Number(order.total))} {order.currency}</strong></div>
              <div className="mt-3 flex justify-between gap-3 text-sm"><span className="text-muted-foreground">Mode de paiement</span><span>{order.payment_method === "fedapay" ? "FedaPay" : order.payment_method === "cash_on_delivery" ? "À la livraison" : order.payment_method === "mobile_money" ? "Mobile Money manuel" : order.payment_method === "manual_transfer" ? "Virement manuel" : "À confirmer"}</span></div>
              <div className="mt-3 flex justify-between gap-3 text-sm"><span className="text-muted-foreground">Paiement</span><strong>{order.payment_status === "paid" ? "Reçu et vérifié" : awaiting ? "En attente de vérification" : order.payment_status === "failed" ? "Non confirmé" : "En attente"}</strong></div>
              <div className="mt-3 flex justify-between gap-3 text-sm"><span className="text-muted-foreground">Commande</span><span>{marketplaceStatus(order.status)}</span></div>
              {order.marketplace_seller_orders?.map((sellerOrder: any) => (
                <div key={sellerOrder.id} className="mt-4 border-t pt-4">
                  <div className="flex flex-wrap justify-between gap-2 text-sm"><strong>Commande boutique #{sellerOrder.order_number}</strong><span>{marketplaceStatus(sellerOrder.status)}</span></div>
                  {sellerOrder.marketplace_shipments?.[0]?.tracking_number && <p className="mt-2 inline-flex items-center gap-2 text-xs text-muted-foreground"><Truck className="h-3.5 w-3.5" />{sellerOrder.marketplace_shipments[0].carrier} · {sellerOrder.marketplace_shipments[0].tracking_number} {sellerOrder.marketplace_shipments[0].tracking_url && <a href={sellerOrder.marketplace_shipments[0].tracking_url} target="_blank" rel="noreferrer" className="ml-1 text-primary underline">Suivre le colis</a>}</p>}
                  {(sellerOrder.marketplace_order_items ?? []).map((item: any) => {
                    const existing = reviews.find((review) => review.seller_order_id === sellerOrder.id && review.product_id === item.product_id);
                    return <OrderItemReview key={sellerOrder.id + ":" + item.product_id} sellerOrderId={sellerOrder.id} item={item} existing={existing} delivered={sellerOrder.status === "delivered"} onSubmitted={load} />;
                  })}
                </div>
              ))}
            </div>

            {order.payment_method === "fedapay" && order.payment_status !== "paid" && order.status !== "cancelled" && (!order.payment_reference || order.payment_status === "failed") && (
              <section className="mt-7 rounded-2xl border border-primary/25 bg-primary/[0.03] p-4 sm:p-5">
                <div className="flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10"><ShieldCheck className="h-5 w-5 text-primary" /></div><div><h2 className="font-semibold">Paiement sécurisé FedaPay</h2><p className="text-xs text-muted-foreground">Votre commande sera confirmée après validation du paiement.</p></div></div>
                <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr]">
                  <div className="space-y-1.5"><Label htmlFor="marketplace-pay-phone">Téléphone Mobile Money</Label><Input id="marketplace-pay-phone" value={payPhone} onChange={e => setPayPhone(e.target.value)} placeholder="+229…" /></div>
                  <div className="space-y-1.5"><Label htmlFor="marketplace-pay-country">Pays</Label><Input id="marketplace-pay-country" value={payCountry} onChange={e => setPayCountry(e.target.value)} /></div>
                </div>
                <Button type="button" disabled={busy} onClick={() => void retryFedaPay()} className="mt-4 w-full rounded-full">{busy ? "Ouverture de FedaPay…" : order.payment_status === "failed" ? "Réessayer le paiement" : "Continuer le paiement"}</Button>
                <p className="mt-3 text-xs text-muted-foreground">La commande ne passe au statut « payé » qu’après réception et vérification du webhook signé FedaPay.</p>
              </section>
            )}
            {order.payment_method === "fedapay" && order.payment_status === "pending" && order.payment_reference && <p className="mt-5 rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">Une transaction FedaPay est en cours de traitement. Évitez de relancer un second paiement ; actualisez cette page après validation.</p>}
            {manualPayment && order.payment_status !== "paid" && order.status !== "cancelled" && (
              <section className="mt-7 rounded-2xl border p-4 sm:p-5">
                <h2 className="font-semibold">Déclarer votre paiement manuel</h2>
                {awaiting ? <p className="mt-2 text-sm text-muted-foreground">Votre déclaration a été reçue. L’équipe financière ElooGo doit vérifier le paiement avant de le marquer comme reçu.</p> : <p className="mt-2 text-sm text-muted-foreground">Après avoir effectué le règlement avec les coordonnées officielles qui vous ont été communiquées, renseignez la référence de transaction. Aucune confirmation automatique n’est effectuée.</p>}
                {!awaiting && <form onSubmit={submitPayment} className="mt-4 space-y-4">
                  <div className="space-y-1.5"><Label>Mode de paiement</Label><select value={method} onChange={e => setMethod(e.target.value as any)} className="h-11 w-full rounded-xl border bg-background px-3 text-sm"><option value="mobile_money">Mobile Money</option><option value="manual_transfer">Virement bancaire</option></select></div>
                  <div className="space-y-1.5"><Label>Référence de transaction</Label><Input required minLength={4} maxLength={120} value={reference} onChange={e => setReference(e.target.value)} placeholder="Référence affichée après le transfert" /></div>
                  <div className="space-y-1.5"><Label>Lien HTTPS vers la preuve (facultatif)</Label><Input type="url" value={proofUrl} onChange={e => setProofUrl(e.target.value)} placeholder="https://…" /></div>
                  <Button type="submit" disabled={busy} className="w-full rounded-full">{busy ? "Envoi…" : "Soumettre pour vérification manuelle"}</Button>
                </form>}
                <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />Le statut « payé » ne sera attribué qu’après contrôle humain par l’équipe financière.</p>
              </section>
            )}
            {order.payment_method === "cash_on_delivery" && order.payment_status !== "paid" && <p className="mt-5 rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">Le règlement est prévu à la réception de votre commande. Aucun paiement en ligne n’a été déclenché.</p>}
            {order.payment_reference && <p className="mt-3 text-xs text-muted-foreground">Référence déclarée : {order.payment_reference}</p>}
            {order.payment_proof_url && <a href={order.payment_proof_url} target="_blank" rel="noreferrer" className="mt-2 block text-xs text-primary underline">Consulter la preuve de paiement</a>}
            <div className="mt-7 flex flex-wrap justify-center gap-3"><Button asChild className="rounded-full"><Link to="/marketplace">Continuer mes achats</Link></Button><Button asChild variant="outline" className="rounded-full"><Link to="/marketplace/compte">Mon espace acheteur</Link></Button></div>
          </div>
        )}
      </div>
      <MarketplaceFooter />
    </main>
  );
}

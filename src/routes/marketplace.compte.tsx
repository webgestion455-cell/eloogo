import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Heart, LogOut, PackageCheck, ShoppingBag, UserRound, MapPin, Trash2, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MarketplacePrivateLayout } from "@/components/marketplace/MarketplaceLayouts";
import { MarketplaceAddToCart } from "@/components/marketplace/AddToCartButton";
import { MarketplaceCountryField, getMarketplaceCallingCode } from "@/components/marketplace/MarketplaceCountryField";
import { MarketplaceFavouriteButton, MarketplaceFavouritesProvider } from "@/components/marketplace/MarketplaceFavourites";
import { supabase } from "@/integrations/supabase/client";
import { getMarketplaceSavedProducts } from "@/lib/marketplace.functions";
import { toast } from "sonner";

export const Route = createFileRoute("/marketplace/compte")({
  head: () => ({
    meta: [
      { title: "Mon compte acheteur — ElooGo Marketplace" },
      { name: "description", content: "Retrouvez vos commandes, leur suivi et vos produits favoris sur ElooGo Marketplace." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MarketplaceBuyerAccount,
});

const orderStatus = (value: string) => ({
  pending: "En attente du vendeur",
  confirmed: "Confirmée",
  processing: "En préparation",
  partially_shipped: "Partiellement expédiée",
  shipped: "Expédiée",
  delivered: "Livrée",
  cancelled: "Annulée",
  disputed: "En litige",
} as Record<string, string>)[value] ?? value;

const paymentStatus = (value: string) => ({
  pending: "En attente",
  awaiting_confirmation: "Vérification manuelle",
  paid: "Paiement vérifié",
  failed: "Non confirmé",
  refunded: "Remboursé",
  partially_refunded: "Partiellement remboursé",
} as Record<string, string>)[value] ?? value;

function MarketplaceBuyerAccount() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [orders, setOrders] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [favourites, setFavourites] = useState<any[]>([]);
  const [addresses, setAddresses] = useState<any[]>([]);
  const [addressLabel, setAddressLabel] = useState("Domicile");
  const [recipientName, setRecipientName] = useState("");
  const [addressPhone, setAddressPhone] = useState("");
  const [streetAddress, setStreetAddress] = useState("");
  const [addressCity, setAddressCity] = useState("");
  const [addressCountry, setAddressCountry] = useState("Bénin");
  const [tab, setTab] = useState<"orders" | "favourites" | "addresses">("orders");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) {
        await navigate({ to: "/auth", search: { mode: "signin", next: "/marketplace/compte" } });
        return;
      }
      setEmail(auth.user.email ?? "");
      const { data: notificationRows } = await (supabase as any).from("marketplace_notifications").select("id,order_id,event_type,title,message,action_url,created_at,read_at").eq("recipient_user_id", auth.user.id).eq("recipient_role","buyer").order("created_at",{ascending:false}).limit(12);
      setNotifications(notificationRows ?? []);
      const [{ data: orderRows, error: orderError }, { data: savedRows, error: savedError }, { data: addressRows, error: addressError }] = await Promise.all([
        (supabase as any).from("marketplace_orders")
          .select("id,order_number,total,currency,status,payment_status,payment_method,created_at,marketplace_seller_orders(id,order_number,status,subtotal,shipping_fee,marketplace_shipments(carrier,tracking_number,tracking_url,status,estimated_delivery_at))")
          .eq("buyer_user_id", auth.user.id)
          .order("created_at", { ascending: false })
          .limit(50),
        (supabase as any).from("marketplace_favourites")
          .select("id,product_id,tenant_id,seller_id,created_at")
          .eq("user_id", auth.user.id)
          .order("created_at", { ascending: false })
          .limit(100),
        (supabase as any).from("marketplace_buyer_addresses")
          .select("id,label,recipient_name,phone,address,city,country,is_default,created_at")
          .eq("user_id", auth.user.id)
          .order("is_default", { ascending: false })
          .order("created_at", { ascending: false }),
      ]);
      if (orderError) throw orderError;
      if (savedError) throw savedError;
      if (addressError) throw addressError;
      setOrders(orderRows ?? []);
      setAddresses(addressRows ?? []);

      const saved = savedRows ?? [];
      const savedProducts = await getMarketplaceSavedProducts({ data: { productIds: saved.map((row: any) => String(row.product_id)) } });
      setFavourites(savedProducts);

    } catch {
      toast.error("Impossible de charger votre espace acheteur.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [navigate]);

  useEffect(() => {
    let channel: any = null;
    let active = true;
    void (async () => {
      await load();
      const { data: auth } = await supabase.auth.getUser();
      if (!active || !auth.user) return;
      channel = supabase.channel("marketplace-buyer-notifications-" + auth.user.id)
        .on("postgres_changes", { event: "*", schema: "public", table: "marketplace_notifications", filter: "recipient_user_id=eq." + auth.user.id }, () => { void load(); })
        .subscribe();
    })();
    return () => { active = false; if (channel) void supabase.removeChannel(channel); };
  }, [load]);

  async function saveAddress(event: React.FormEvent) {
    event.preventDefault();
    if (recipientName.trim().length < 2 || addressPhone.trim().length < 6 || streetAddress.trim().length < 3 || addressCity.trim().length < 2 || addressCountry.trim().length < 2) {
      toast.error("Complétez le nom, le téléphone et l’adresse de livraison.");
      return;
    }
    setRefreshing(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("authentication_required");
      const { error } = await (supabase as any).from("marketplace_buyer_addresses").insert({
        user_id: auth.user.id, label: addressLabel.trim(), recipient_name: recipientName.trim(),
        phone: addressPhone.trim(), address: streetAddress.trim(), city: addressCity.trim(),
        country: addressCountry.trim(), is_default: addresses.length === 0,
      });
      if (error) throw error;
      setAddressLabel("Domicile"); setRecipientName(""); setAddressPhone(""); setStreetAddress(""); setAddressCity(""); setAddressCountry("Bénin");
      toast.success("Adresse enregistrée.");
      await load();
    } catch {
      toast.error("Impossible d’enregistrer cette adresse. Vérifiez les champs et réessayez.");
    } finally { setRefreshing(false); }
  }

  async function setDefaultAddress(id: string) {
    setRefreshing(true);
    try {
      const { error } = await (supabase as any).rpc("marketplace_buyer_set_default_address", { p_address: id });
      if (error) throw error;
      await load();
      toast.success("Adresse par défaut mise à jour.");
    } catch { toast.error("Impossible de définir cette adresse par défaut."); }
    finally { setRefreshing(false); }
  }

  async function deleteAddress(address: any) {
    setRefreshing(true);
    try {
      const { error } = await (supabase as any).from("marketplace_buyer_addresses").delete().eq("id", address.id);
      if (error) throw error;
      if (address.is_default) {
        const { data: next } = await (supabase as any).from("marketplace_buyer_addresses").select("id").order("created_at", { ascending: true }).limit(1).maybeSingle();
        if (next?.id) await (supabase as any).rpc("marketplace_buyer_set_default_address", { p_address: next.id });
      }
      await load();
      toast.success("Adresse supprimée.");
    } catch { toast.error("Impossible de supprimer cette adresse."); }
    finally { setRefreshing(false); }
  }

  async function signOut() {
    setRefreshing(true);
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error("La déconnexion n’a pas abouti.");
      setRefreshing(false);
      return;
    }
    await navigate({ to: "/marketplace" });
  }

  const deliveredCount = orders.filter((order) => order.status === "delivered").length;
  const pendingPaymentCount = orders.filter((order) => order.payment_status !== "paid" && order.status !== "cancelled").length;

  return (
    <MarketplaceFavouritesProvider>
      <MarketplacePrivateLayout>
      <main className="marketplace-shell min-h-screen bg-background text-foreground">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-11">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[.16em] text-primary">Votre espace personnel</p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Mon compte acheteur</h1>
              <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground"><UserRound className="h-4 w-4" />{email || "Compte connecté"}</p>
            </div>
            <Button variant="outline" className="rounded-full" disabled={refreshing} onClick={() => void signOut()}><LogOut className="mr-2 h-4 w-4" />Déconnexion</Button>
          </div>

          {loading ? (
            <div className="mt-8 grid gap-4 md:grid-cols-3"><div className="h-28 animate-pulse rounded-2xl bg-muted" /><div className="h-28 animate-pulse rounded-2xl bg-muted" /><div className="h-28 animate-pulse rounded-2xl bg-muted" /></div>
          ) : (
            <>
              <section aria-label="Notifications de commandes" className="mt-7 rounded-2xl border bg-card p-4 sm:p-5"><div className="flex items-center justify-between gap-3"><h2 className="font-semibold">Notifications de commande</h2><span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">{notifications.filter((n:any)=>!n.read_at).length} nouvelle(s)</span></div>{notifications.length?<div className="mt-3 divide-y">{notifications.map((n:any)=><div key={n.id} className="flex items-start gap-3 py-3"><span className={"mt-1 h-2.5 w-2.5 shrink-0 rounded-full "+(n.read_at?"bg-muted-foreground/25":"bg-primary")}/><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{n.title}</p><p className="mt-1 text-sm text-muted-foreground">{n.message}</p><p className="mt-1 text-[11px] text-muted-foreground">{new Date(n.created_at).toLocaleString("fr-FR")}</p></div><div className="flex shrink-0 flex-col items-end gap-2"><Link to="/marketplace/commande/$orderId" params={{orderId:String(n.order_id ?? "")}} className="text-xs font-semibold text-primary">Suivre</Link>{!n.read_at&&<button type="button" aria-label="Marquer comme lu" onClick={async()=>{const {error}=await (supabase as any).from("marketplace_notifications").update({read_at:new Date().toISOString()}).eq("id",n.id);if(!error)setNotifications((current:any[])=>current.map((item:any)=>item.id===n.id?{...item,read_at:new Date().toISOString()}:item));}} className="rounded-full border p-2 text-muted-foreground hover:bg-muted"><CheckCheck className="h-4 w-4"/></button>}</div></div>)}</div>:<p className="mt-3 text-sm text-muted-foreground">Les confirmations et changements de statut de vos commandes apparaîtront ici.</p>}</section>
              <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-3">
                <article className="rounded-2xl border bg-card p-4 sm:p-5"><ShoppingBag className="h-5 w-5 text-primary" /><p className="mt-4 text-xs text-muted-foreground">Commandes passées</p><p className="mt-1 text-2xl font-semibold tabular-nums">{orders.length}</p></article>
                <article className="rounded-2xl border bg-card p-4 sm:p-5"><PackageCheck className="h-5 w-5 text-primary" /><p className="mt-4 text-xs text-muted-foreground">Commandes livrées</p><p className="mt-1 text-2xl font-semibold tabular-nums">{deliveredCount}</p></article>
                <article className="col-span-2 rounded-2xl border bg-card p-4 sm:col-span-1 sm:p-5"><Heart className="h-5 w-5 text-primary" /><p className="mt-4 text-xs text-muted-foreground">Produits favoris</p><p className="mt-1 text-2xl font-semibold tabular-nums">{favourites.length}</p><p className="mt-1 text-xs text-muted-foreground">{pendingPaymentCount} commande(s) avec paiement à suivre</p></article>
              </div>

              <div className="mt-9 flex gap-2 border-b border-border pb-3">
                <button type="button" onClick={() => setTab("orders")} aria-pressed={tab === "orders"} className={"min-h-10 rounded-full px-4 text-sm font-semibold " + (tab === "orders" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>Mes commandes ({orders.length})</button>
                <button type="button" onClick={() => setTab("favourites")} aria-pressed={tab === "favourites"} className={"min-h-10 rounded-full px-4 text-sm font-semibold " + (tab === "favourites" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>Mes favoris ({favourites.length})</button>
                <button type="button" onClick={() => setTab("addresses")} aria-pressed={tab === "addresses"} className={"min-h-10 rounded-full px-4 text-sm font-semibold " + (tab === "addresses" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>Mes adresses ({addresses.length})</button>
              </div>

              {tab === "orders" ? (
                <section className="mt-5 space-y-3">
                  {orders.map((order) => (
                    <article key={order.id} className="rounded-2xl border bg-card p-4 sm:p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div><p className="font-semibold">Commande #{order.order_number}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(order.created_at).toLocaleString("fr-FR")}</p></div>
                        <div className="flex flex-wrap gap-2"><span className="rounded-full bg-muted px-3 py-1 text-xs font-medium">{orderStatus(order.status)}</span><span className="rounded-full border border-border px-3 py-1 text-xs">{paymentStatus(order.payment_status)}</span></div>
                      </div>
                      <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-border pt-4">
                        <div><p className="text-xs text-muted-foreground">Total de la commande</p><p className="mt-1 text-lg font-semibold text-primary">{new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Number(order.total))} {order.currency}</p><p className="mt-1 text-xs text-muted-foreground">{order.marketplace_seller_orders?.length ?? 0} boutique(s)</p></div>
                        <Button asChild variant="outline" className="min-h-10 rounded-full"><Link to="/marketplace/commande/$orderId" params={{ orderId: order.id }}>Détails et suivi <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
                      </div>
                      {(order.marketplace_seller_orders ?? []).flatMap((sellerOrder: any) => sellerOrder.marketplace_shipments ?? []).filter((shipment: any) => shipment.tracking_number).map((shipment: any, index: number) => (
                        <div key={order.id + "-tracking-" + index} className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-muted/50 px-3 py-2 text-xs">
                          <PackageCheck className="h-4 w-4 text-primary" /><span className="font-medium">{shipment.carrier || "Transporteur"} · {shipment.tracking_number}</span>
                          {shipment.tracking_url && <a href={shipment.tracking_url} target="_blank" rel="noreferrer" className="font-semibold text-primary underline">Suivre le colis</a>}
                        </div>
                      ))}
                    </article>
                  ))}
                  {!orders.length && <div className="rounded-3xl border border-dashed bg-card px-6 py-14 text-center"><PackageCheck className="mx-auto h-9 w-9 text-muted-foreground" /><h2 className="mt-4 font-semibold">Aucune commande pour le moment</h2><p className="mt-2 text-sm text-muted-foreground">Vos commandes et leurs informations de suivi apparaîtront ici.</p><Button asChild className="mt-5 rounded-full"><Link to="/marketplace">Explorer le catalogue</Link></Button></div>}
                </section>
              ) : tab === "favourites" ? (
                <section className="mt-5">
                  <div className="marketplace-product-grid grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                    {favourites.map((product: any) => (
                      <article key={product.id} className="group relative overflow-hidden rounded-2xl border bg-card">
                        {product.sourceType === "external" ? (
                          <Link to="/marketplace/p/$productId" params={{ productId: product.id }} className="block">
                            <div className="aspect-square bg-muted">{product.image ? <img src={product.image} alt={product.title} loading="lazy" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center"><ShoppingBag className="h-8 w-8 text-muted-foreground/40" /></div>}</div>
                            <div className="p-3"><h3 className="line-clamp-2 min-h-10 text-sm font-medium">{product.title}</h3><p className="mt-2 text-sm font-semibold text-primary">{new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(product.amount)} {product.currency}</p></div>
                          </Link>
                        ) : (
                          <Link to="/marketplace/p/$productId" params={{ productId: product.id }} className="block">
                            <div className="aspect-square bg-muted">{product.image ? <img src={product.image} alt={product.title} loading="lazy" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center"><ShoppingBag className="h-8 w-8 text-muted-foreground/40" /></div>}</div>
                            <div className="p-3"><h3 className="line-clamp-2 min-h-10 text-sm font-medium">{product.title}</h3><p className="mt-2 text-sm font-semibold text-primary">{product.amount == null ? "Prix sur demande" : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(product.amount) + " " + product.currency}</p></div>
                          </Link>
                        )}
                        <MarketplaceFavouriteButton productId={product.id} tenantId={product.tenantId} sellerId={product.sellerId} onToggle={() => void load()} />
                        <div className="border-t p-3"><MarketplaceAddToCart productId={product.id} compact disabled={!product.available || product.amount == null} cartItem={{ product_id: product.id, tenant_id: product.tenantId, seller_id: product.sellerId, title: product.title, price: Number(product.amount ?? 0), currency: product.currency, image: product.image, seller_name: product.tenantName, seller_slug: product.tenantSlug, source_type: product.sourceType, shipping_fee: 0, available_quantity: product.quantity, available: product.available }} /></div>
                      </article>
                    ))}
                  </div>
                  {!favourites.length && <div className="rounded-3xl border border-dashed bg-card px-6 py-14 text-center"><Heart className="mx-auto h-9 w-9 text-muted-foreground" /><h2 className="mt-4 font-semibold">Votre liste est encore vide</h2><p className="mt-2 text-sm text-muted-foreground">Ajoutez un produit à vos favoris pour le retrouver facilement ici.</p><Button asChild className="mt-5 rounded-full"><Link to="/marketplace">Découvrir les produits</Link></Button></div>}
                </section>
              ) : tab === "addresses" ? (
                <section className="mt-5 grid gap-5 lg:grid-cols-[.9fr_1.1fr]">
                  <form onSubmit={saveAddress} className="h-fit space-y-3 rounded-2xl border bg-card p-5">
                    <div><p className="text-xs font-semibold uppercase tracking-wide text-primary">Carnet d’adresses</p><h2 className="mt-1 text-lg font-semibold">Ajouter une adresse</h2></div>
                    <div><Label htmlFor="buyer-address-label">Nom de l’adresse</Label><Input id="buyer-address-label" value={addressLabel} onChange={event=>setAddressLabel(event.target.value)} maxLength={50} placeholder="Domicile, Bureau…" /></div>
                    <div><Label htmlFor="buyer-recipient">Nom du destinataire</Label><Input id="buyer-recipient" value={recipientName} onChange={event=>setRecipientName(event.target.value)} maxLength={120} required /></div>
                    <div><Label htmlFor="buyer-phone">Téléphone</Label><Input id="buyer-phone" type="tel" value={addressPhone} onChange={event=>setAddressPhone(event.target.value)} maxLength={30} required /></div>
                    <div><Label htmlFor="buyer-street">Adresse complète</Label><Input id="buyer-street" value={streetAddress} onChange={event=>setStreetAddress(event.target.value)} maxLength={300} required /></div>
                    <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="buyer-city">Ville</Label><Input id="buyer-city" value={addressCity} onChange={event=>setAddressCity(event.target.value)} maxLength={100} required /></div><div><Label htmlFor="buyer-country">Pays</Label><MarketplaceCountryField id="buyer-country" value={addressCountry} onChange={(next)=>{setAddressCountry(next);const dial=getMarketplaceCallingCode(next);if(dial&&!addressPhone.trim())setAddressPhone(dial+" ");}} /></div></div>
                    <Button type="submit" disabled={refreshing} className="min-h-11 w-full rounded-full">Enregistrer l’adresse</Button>
                  </form>
                  <div className="space-y-3">
                    {addresses.map(address=><article key={address.id} className="rounded-2xl border bg-card p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2"><MapPin className="h-4 w-4 text-primary"/><h3 className="font-semibold">{address.label}</h3>{address.is_default&&<span className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-semibold text-primary">Par défaut</span>}</div><p className="mt-2 text-sm font-medium">{address.recipient_name}</p><p className="mt-1 text-sm text-muted-foreground">{address.phone}</p><p className="mt-1 text-sm text-muted-foreground">{address.address}, {address.city}, {address.country}</p></div><Button type="button" variant="ghost" size="icon" disabled={refreshing} aria-label="Supprimer cette adresse" onClick={()=>void deleteAddress(address)}><Trash2 className="h-4 w-4 text-destructive"/></Button></div>
                      {!address.is_default&&<Button type="button" variant="outline" size="sm" disabled={refreshing} className="mt-4 rounded-full" onClick={()=>void setDefaultAddress(address.id)}>Définir par défaut</Button>}
                    </article>)}
                    {!addresses.length&&<div className="rounded-2xl border border-dashed bg-card px-6 py-12 text-center"><MapPin className="mx-auto h-8 w-8 text-muted-foreground"/><h3 className="mt-3 font-semibold">Aucune adresse enregistrée</h3><p className="mt-2 text-sm text-muted-foreground">Ajoutez une adresse pour accélérer vos prochaines commandes.</p></div>}
                  </div>
                </section>
              ) : null}
            </>
          )}
        </div>
      </main>
      </MarketplacePrivateLayout>
    </MarketplaceFavouritesProvider>
  );
}

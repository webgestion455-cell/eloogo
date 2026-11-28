import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Heart, LogOut, PackageCheck, ShoppingBag, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MarketplaceHeader, MarketplaceFooter } from "@/components/marketplace/MarketplaceChrome";
import { MarketplaceAddToCart } from "@/components/marketplace/AddToCartButton";
import { MarketplaceFavouriteButton, MarketplaceFavouritesProvider } from "@/components/marketplace/MarketplaceFavourites";
import { supabase } from "@/integrations/supabase/client";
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
  const [favourites, setFavourites] = useState<any[]>([]);
  const [tab, setTab] = useState<"orders" | "favourites">("orders");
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
      const [{ data: orderRows, error: orderError }, { data: savedRows, error: savedError }] = await Promise.all([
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
      ]);
      if (orderError) throw orderError;
      if (savedError) throw savedError;
      setOrders(orderRows ?? []);

      const saved = savedRows ?? [];
      const tenantProductIds = saved.filter((row: any) => row.tenant_id).map((row: any) => String(row.product_id));
      const externalProductIds = saved.filter((row: any) => row.seller_id).map((row: any) => String(row.product_id));
      const [tenantProducts, externalProducts] = await Promise.all([
        tenantProductIds.length
          ? (supabase as any).from("records").select("id,tenant_id,title,amount,data,status,tenants!inner(name,slug,currency)").in("id", tenantProductIds).eq("kind", "product").eq("is_public", true)
          : Promise.resolve({ data: [], error: null }),
        externalProductIds.length
          ? (supabase as any).from("marketplace_external_products").select("id,title,description,category,price,currency,image_urls,quantity,marketplace_sellers!inner(id,store_name,store_slug)").in("id", externalProductIds).eq("status", "published")
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (tenantProducts.error) throw tenantProducts.error;
      if (externalProducts.error) throw externalProducts.error;

      const tenantById = new Map((tenantProducts.data ?? []).map((row: any) => {
        const data = row.data && typeof row.data === "object" ? row.data : {};
        const tenant = row.tenants;
        const rawImage = String(data.image_url ?? data.image ?? "");
        const image = rawImage.startsWith("https://") ? rawImage : rawImage.startsWith("/api/public/media/") ? "https://eloogo.app" + rawImage : rawImage.startsWith(String(row.tenant_id) + "/") ? "https://eloogo.app/api/public/media/" + rawImage : "";
        const rawQuantity = data.quantity;
        const quantity = rawQuantity == null || rawQuantity === "" ? null : Number(rawQuantity);
        const available = quantity == null ? ["en stock", "disponible"].includes(String(row.status ?? "").toLocaleLowerCase("fr")) : Number.isFinite(quantity) && quantity > 0;
        return [String(row.id), {
          id: String(row.id), sourceType: "eloogo", tenantId: String(row.tenant_id), sellerId: null,
          title: String(row.title ?? "Produit"), amount: row.amount == null && data.price == null ? null : Number(row.amount ?? data.price),
          currency: String(data.currency ?? tenant?.currency ?? "XOF"), image,
          tenantName: String(tenant?.name ?? "Boutique ElooGo"), tenantSlug: String(tenant?.slug ?? ""),
          category: String(data.category ?? ""), quantity, available,
        }];
      }));
      const externalById = new Map((externalProducts.data ?? []).map((row: any) => {
        const seller = row.marketplace_sellers;
        const image = Array.isArray(row.image_urls) && typeof row.image_urls[0] === "string" && row.image_urls[0].startsWith("https://") ? row.image_urls[0] : "";
        return [String(row.id), {
          id: String(row.id), sourceType: "external", tenantId: null, sellerId: String(seller?.id ?? ""),
          title: String(row.title ?? "Produit"), amount: Number(row.price), currency: String(row.currency ?? "XOF"), image,
          tenantName: String(seller?.store_name ?? "Boutique partenaire"), tenantSlug: String(seller?.store_slug ?? ""),
          category: String(row.category ?? ""), quantity: Number(row.quantity ?? 0), available: Number(row.quantity ?? 0) > 0,
        }];
      }));
      const mapped = saved.map((row: any) => tenantById.get(String(row.product_id)) ?? externalById.get(String(row.product_id))).filter(Boolean);
      setFavourites(mapped);
    } catch {
      toast.error("Impossible de charger votre espace acheteur.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [navigate]);

  useEffect(() => { void load(); }, [load]);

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
      <main className="marketplace-shell min-h-screen bg-background text-foreground">
        <MarketplaceHeader />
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
              <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-3">
                <article className="rounded-2xl border bg-card p-4 sm:p-5"><ShoppingBag className="h-5 w-5 text-primary" /><p className="mt-4 text-xs text-muted-foreground">Commandes passées</p><p className="mt-1 text-2xl font-semibold tabular-nums">{orders.length}</p></article>
                <article className="rounded-2xl border bg-card p-4 sm:p-5"><PackageCheck className="h-5 w-5 text-primary" /><p className="mt-4 text-xs text-muted-foreground">Commandes livrées</p><p className="mt-1 text-2xl font-semibold tabular-nums">{deliveredCount}</p></article>
                <article className="col-span-2 rounded-2xl border bg-card p-4 sm:col-span-1 sm:p-5"><Heart className="h-5 w-5 text-primary" /><p className="mt-4 text-xs text-muted-foreground">Produits favoris</p><p className="mt-1 text-2xl font-semibold tabular-nums">{favourites.length}</p><p className="mt-1 text-xs text-muted-foreground">{pendingPaymentCount} commande(s) avec paiement à suivre</p></article>
              </div>

              <div className="mt-9 flex gap-2 border-b border-border pb-3">
                <button type="button" onClick={() => setTab("orders")} aria-pressed={tab === "orders"} className={"min-h-10 rounded-full px-4 text-sm font-semibold " + (tab === "orders" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>Mes commandes ({orders.length})</button>
                <button type="button" onClick={() => setTab("favourites")} aria-pressed={tab === "favourites"} className={"min-h-10 rounded-full px-4 text-sm font-semibold " + (tab === "favourites" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>Mes favoris ({favourites.length})</button>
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
              ) : (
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
              )}
            </>
          )}
        </div>
        <MarketplaceFooter />
      </main>
    </MarketplaceFavouritesProvider>
  );
}

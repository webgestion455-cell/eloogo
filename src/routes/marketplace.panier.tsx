import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { MarketplaceCartLayout } from "@/components/marketplace/MarketplaceLayouts";
import { ArrowLeft, ArrowRight, Minus, Plus, ShoppingBag, Trash2, Truck, ShieldCheck, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export const Route = createFileRoute("/marketplace/panier")({
  head: () => ({ meta: [{ title: "Mon panier — ElooGo Marketplace" }, { name: "description", content: "Vérifiez votre sélection et finalisez votre commande sur ElooGo Marketplace." }, { name: "robots", content: "noindex" }] }),
  component: MarketplaceCartPage,
});

type CartLine = {
  product_id: string; quantity: number; tenant_id: string | null; seller_id: string | null;
  title: string; price: number; currency: string; image: string; seller_name: string;
  seller_slug: string; source_type: string; shipping_fee: number;
  available_quantity?: number | null; available?: boolean;
};
const GUEST_CART_KEY = "eloogo_marketplace_guest_cart";
const money = (n: number, c: string) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(n) + " " + c;
function readGuestCart(): CartLine[] {
  try { const rows = JSON.parse(localStorage.getItem(GUEST_CART_KEY) || "[]"); return Array.isArray(rows) ? rows : []; }
  catch { return []; }
}
function writeGuestCart(lines: CartLine[]) {
  localStorage.setItem(GUEST_CART_KEY, JSON.stringify(lines));
  window.dispatchEvent(new CustomEvent("eloogo:cart-updated"));
}

function MarketplaceCartPage() {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const currency = lines[0]?.currency ?? "XOF";
  const mixed = lines.some((line) => line.currency !== currency);
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  const canCheckout = !loading && lines.length > 0 && !mixed && !lines.some((line) => line.available === false);
  const sellerGroups = useMemo(() => {
    const groups = new Map<string, { name: string; lines: CartLine[] }>();
    for (const line of lines) {
      const key = line.seller_id ?? line.tenant_id ?? line.seller_slug ?? line.seller_name;
      const group = groups.get(key) ?? { name: line.seller_name || "Boutique partenaire", lines: [] };
      group.lines.push(line);
      groups.set(key, group);
    }
    return [...groups.values()];
  }, [lines]);
  const totalsByCurrency = useMemo(() => {
    const totals = new Map<string, { subtotal: number; shipping: number }>();
    for (const line of lines) {
      const currencyCode = line.currency || "XOF";
      const current = totals.get(currencyCode) ?? { subtotal: 0, shipping: 0 };
      current.subtotal += Number(line.price) * line.quantity;
      totals.set(currencyCode, current);
    }
    const shippingBySeller = new Map<string, { currency: string; fee: number }>();
    for (const line of lines) shippingBySeller.set((line.seller_id ?? line.tenant_id ?? line.seller_slug) + ":" + line.currency, { currency: line.currency || "XOF", fee: Number(line.shipping_fee ?? 0) });
    for (const { currency: code, fee } of shippingBySeller.values()) { const current = totals.get(code) ?? { subtotal: 0, shipping: 0 }; current.shipping += fee; totals.set(code, current); }
    return [...totals.entries()].map(([code, values]) => ({ currency: code, ...values }));
  }, [lines]);

  async function load() {
    setLoading(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      setAuthenticated(Boolean(auth.user));
      if (!auth.user) { setLines(readGuestCart()); return; }
      let pending = readGuestCart();
      while (pending.length) {
        const item = pending[0];
        const { error } = await (supabase as any).rpc("marketplace_cart_add", { p_product: item.product_id, p_quantity: item.quantity });
        if (error) { toast.error(item.title + " n’a pas pu être synchronisé (stock ou disponibilité)."); break; }
        pending = pending.slice(1);
        writeGuestCart(pending);
      }
      const { data, error } = await (supabase as any).rpc("marketplace_cart_get");
      if (error) throw error;
      setLines((data ?? []) as CartLine[]);
    } catch {
      toast.error("Impossible de charger votre panier.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  async function updateQuantity(id: string, quantity: number) {
    if (updatingId) return;
    setUpdatingId(id);
    try {
      if (!authenticated) {
        const current = readGuestCart();
        const line = current.find((item) => item.product_id === id);
        if (quantity > 0 && line) {
          if (line.available === false) throw new Error("product_unavailable");
          if (line.available_quantity != null && quantity > line.available_quantity) throw new Error("insufficient_stock");
        }
        const next = current.map((item) => item.product_id === id ? { ...item, quantity } : item).filter((item) => item.quantity > 0);
        writeGuestCart(next); setLines(next); return;
      }
      const { error } = await (supabase as any).rpc("marketplace_cart_update", { p_product: id, p_quantity: quantity });
      if (error) throw error;
      setLines((current) => quantity === 0 ? current.filter((item) => item.product_id !== id) : current.map((item) => item.product_id === id ? { ...item, quantity } : item));
      window.dispatchEvent(new CustomEvent("eloogo:cart-updated"));
    } catch (error) {
      const message = String((error as any)?.message ?? "");
      toast.error(message.includes("insufficient_stock") ? "La quantité dépasse le stock disponible." : message.includes("product_unavailable") ? "Ce produit n’est plus disponible." : "Mise à jour impossible. Réessayez.");
    } finally { setUpdatingId(null); }
  }

  return (
    <MarketplaceCartLayout>
      <main className="marketplace-cart-page min-h-[70vh] bg-background text-foreground">
        <div className="mx-auto w-full max-w-7xl px-4 py-7 sm:px-6 sm:py-10 lg:py-12">
          <Link to="/marketplace" className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground transition hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Continuer mes achats</Link>
          <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-4">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[.18em] text-primary">Votre sélection</p>
              <h1 className="mt-2 text-3xl font-bold tracking-[-.035em] sm:text-4xl">Mon panier <span className="font-medium text-muted-foreground">({itemCount})</span></h1>
              <p className="mt-2 text-sm text-muted-foreground">Vérifiez vos articles avant de passer commande.</p>
            </div>
            <span className="hidden items-center gap-2 text-xs font-medium text-muted-foreground sm:inline-flex"><ShieldCheck className="h-4 w-4 text-primary" /> Prix et stocks revérifiés</span>
          </div>

          {loading ? (
            <div role="status" className="mt-8 grid min-h-56 place-items-center rounded-3xl border bg-card p-10 text-center text-sm text-muted-foreground">Chargement de votre sélection…</div>
          ) : lines.length === 0 ? (
            <div className="mt-8 rounded-3xl border border-dashed bg-card px-6 py-16 text-center">
              <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-primary/10 text-primary"><ShoppingBag className="h-8 w-8" /></span>
              <h2 className="mt-5 text-2xl font-bold tracking-tight">Votre panier est vide</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">Explorez les univers ElooGo et ajoutez les produits qui vous plaisent.</p>
              <Button asChild className="mt-7 h-12 rounded-xl px-7"><Link to="/marketplace">Découvrir les produits <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
            </div>
          ) : (
            <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] xl:gap-8">
              <div className="min-w-0 space-y-5">
                {sellerGroups.map((group) => (
                  <section key={group.name} className="min-w-0 overflow-hidden rounded-3xl border bg-card shadow-sm">
                    <header className="flex min-h-14 items-center gap-2 border-b px-4 py-3 sm:px-6">
                      <Store className="h-4 w-4 shrink-0 text-primary" />
                      <h2 className="min-w-0 flex-1 truncate text-sm font-bold">{group.name}</h2>
                      <span className="shrink-0 text-xs text-muted-foreground">{group.lines.length} produit{group.lines.length > 1 ? "s" : ""}</span>
                    </header>
                    <div className="px-4 sm:px-6">
                      {group.lines.map((line) => (
                        <article key={line.product_id} className="grid grid-cols-[88px_minmax(0,1fr)] gap-3 border-b py-5 last:border-0 sm:grid-cols-[112px_minmax(0,1fr)_auto] sm:gap-5">
                          <div className="aspect-square overflow-hidden rounded-2xl bg-muted">
                            {line.image?.startsWith("https://") ? <img src={line.image} alt={line.title} width={224} height={224} loading="lazy" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center"><ShoppingBag className="h-7 w-7 text-muted-foreground/40" /></div>}
                          </div>
                          <div className="min-w-0">
                            <h3 className="line-clamp-2 text-sm font-bold leading-5 sm:text-base">{line.title}</h3>
                            <p className="mt-1.5 text-sm font-semibold text-muted-foreground">{money(line.price, line.currency)}</p>
                            {line.available === false && <p className="mt-1 text-xs font-medium text-destructive">Indisponible — retirez cet article pour continuer</p>}
                            {line.available_quantity != null && <p className="mt-1 text-[11px] text-muted-foreground">Stock disponible : {line.available_quantity}</p>}
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <div className="inline-flex h-10 items-center rounded-xl border bg-background p-1">
                                <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg" aria-label={"Diminuer la quantité de " + line.title} disabled={updatingId === line.product_id} onClick={() => void updateQuantity(line.product_id, line.quantity - 1)}><Minus className="h-3.5 w-3.5" /></Button>
                                <span className="min-w-7 text-center text-sm font-bold tabular-nums">{line.quantity}</span>
                                <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg" aria-label={"Augmenter la quantité de " + line.title} disabled={updatingId === line.product_id || line.quantity >= 99 || line.available === false} onClick={() => void updateQuantity(line.product_id, line.quantity + 1)}><Plus className="h-3.5 w-3.5" /></Button>
                              </div>
                              <Button variant="ghost" size="icon" className="h-10 w-10 rounded-xl text-muted-foreground hover:text-destructive" aria-label={"Retirer " + line.title} disabled={updatingId === line.product_id} onClick={() => void updateQuantity(line.product_id, 0)}><Trash2 className="h-4 w-4" /></Button>
                            </div>
                          </div>
                          <p className="col-start-2 self-start text-sm font-extrabold text-foreground sm:col-start-auto sm:min-w-24 sm:text-right">{money(Number(line.price) * line.quantity, line.currency)}</p>
                        </article>
                      ))}
                    </div>
                  </section>
                ))}
              </div>

              <aside className="marketplace-cart-summary min-w-0 rounded-3xl border bg-card p-5 shadow-elegant sm:p-6">
                <p className="text-[11px] font-bold uppercase tracking-[.16em] text-primary">Finaliser</p>
                <h2 className="mt-2 text-xl font-bold tracking-tight">Résumé de la commande</h2>
                <div className="mt-6 space-y-5">{totalsByCurrency.map((total) => <div key={total.currency}>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Montants · {total.currency}</p>
                  <div className="mt-3 flex justify-between gap-3 text-sm"><span className="text-muted-foreground">Sous-total</span><strong>{money(total.subtotal, total.currency)}</strong></div>
                  <div className="mt-3 flex justify-between gap-3 text-sm"><span className="text-muted-foreground">Livraison estimée</span><strong>{authenticated ? money(total.shipping, total.currency) : "À confirmer"}</strong></div>
                  <div className="mt-4 flex justify-between gap-3 border-t pt-4 text-base"><strong>Total estimé</strong><strong className="text-primary">{money(total.subtotal + (authenticated ? total.shipping : 0), total.currency)}</strong></div>
                </div>)}</div>
                {mixed && <p className="mt-4 rounded-xl bg-destructive/10 p-3 text-xs leading-5 text-destructive">Plusieurs devises sont présentes. Séparez les articles par devise pour passer une commande.</p>}
                {canCheckout ? <Button asChild className="mt-6 h-12 w-full rounded-xl text-sm font-bold"><Link to="/marketplace/checkout">Passer à la caisse <ArrowRight className="ml-2 h-4 w-4" /></Link></Button> : <Button disabled className="mt-6 h-12 w-full rounded-xl text-sm font-bold">Passer à la caisse</Button>}
                <Button asChild variant="outline" className="mt-2 h-11 w-full rounded-xl"><Link to="/marketplace">Continuer mes achats</Link></Button>
                <div className="mt-6 space-y-3 border-t pt-5 text-xs leading-5 text-muted-foreground">
                  <p className="flex items-start gap-2"><Truck className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> Frais définitifs calculés par boutique au moment de la commande.</p>
                  <p className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> Prix et stocks revérifiés côté serveur avant validation.</p>
                </div>
              </aside>
            </div>
          )}
        </div>
      </main>
    </MarketplaceCartLayout>
  );
}

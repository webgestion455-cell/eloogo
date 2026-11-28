import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { MarketplaceHeader, MarketplaceFooter } from "@/components/marketplace/MarketplaceChrome";
import { ArrowLeft, Minus, Plus, ShoppingBag, Trash2, Truck, ShieldCheck, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export const Route = createFileRoute("/marketplace/panier")({
  head: () => ({ meta: [{ title: "Mon panier — ElooGo Marketplace" }, { name: "robots", content: "noindex" }] }),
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
    <main className="marketplace-shell min-h-screen bg-background text-foreground">
      <MarketplaceHeader />
      <div className="mx-auto w-full max-w-7xl px-4 py-7 sm:px-6 sm:py-10">
        <Link to="/marketplace" className="inline-flex min-h-10 items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Continuer mes achats</Link>
        <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <section className="min-w-0">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div><p className="text-xs font-semibold uppercase tracking-[.16em] text-primary">Votre sélection</p><h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Mon panier</h1></div>
              <span className="text-sm text-muted-foreground">{lines.reduce((sum, line) => sum + line.quantity, 0)} article(s)</span>
            </div>
            {loading ? <div className="mt-7 rounded-2xl border bg-card p-10 text-center text-sm text-muted-foreground">Chargement de votre sélection…</div>
              : lines.length === 0 ? <div className="mt-7 rounded-3xl border bg-card px-6 py-14 text-center"><ShoppingBag className="mx-auto h-12 w-12 text-primary/70" /><h2 className="mt-4 text-xl font-semibold">Votre panier est vide</h2><p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">Parcourez les boutiques et ajoutez les produits qui vous plaisent.</p><Button asChild className="mt-6 h-11 rounded-full px-6"><Link to="/marketplace">Découvrir les produits</Link></Button></div>
              : <div className="mt-7 space-y-3">{lines.map((line) => <article key={line.product_id} className="flex gap-3 rounded-2xl border bg-card p-3 sm:gap-5 sm:p-4">
                <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-muted sm:h-28 sm:w-28">{line.image?.startsWith("https://") ? <img src={line.image} alt={line.title} className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center"><ShoppingBag className="h-7 w-7 text-muted-foreground/40" /></div>}</div>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 text-xs text-muted-foreground"><Store className="h-3 w-3" /> {line.seller_name}</p>
                  <h2 className="mt-1 line-clamp-2 text-sm font-semibold sm:text-base">{line.title}</h2>
                  <p className="mt-2 font-semibold text-primary">{money(line.price, line.currency)}</p>
                  {line.available === false && <p className="mt-1 text-xs font-medium text-destructive">Indisponible — retirez cet article pour continuer</p>}
                  {line.available_quantity != null && <p className="mt-1 text-xs text-muted-foreground">Stock disponible : {line.available_quantity}</p>}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex items-center gap-2 rounded-full border p-1">
                      <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full" aria-label="Diminuer la quantité" disabled={updatingId === line.product_id} onClick={() => void updateQuantity(line.product_id, line.quantity - 1)}><Minus className="h-3.5 w-3.5" /></Button>
                      <span className="min-w-6 text-center text-sm font-semibold tabular-nums">{line.quantity}</span>
                      <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full" aria-label="Augmenter la quantité" disabled={updatingId === line.product_id || line.quantity >= 99 || line.available === false || (line.available_quantity != null && line.quantity >= line.available_quantity)} onClick={() => void updateQuantity(line.product_id, line.quantity + 1)}><Plus className="h-3.5 w-3.5" /></Button>
                    </div>
                    <Button variant="ghost" size="sm" className="text-destructive" disabled={updatingId === line.product_id} onClick={() => void updateQuantity(line.product_id, 0)}><Trash2 className="mr-1 h-4 w-4" /> Retirer</Button>
                  </div>
                </div>
              </article>)}</div>}
          </section>
          <aside className="marketplace-cart-summary h-fit rounded-3xl border bg-card p-5 sm:p-6">
            <h2 className="text-lg font-semibold">Résumé de la commande</h2>
            <div className="mt-5 space-y-4">{totalsByCurrency.map((total) => <div key={total.currency} className="rounded-xl border p-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Récapitulatif · {total.currency}</p><div className="mt-3 flex justify-between text-sm"><span className="text-muted-foreground">Sous-total</span><strong>{money(total.subtotal, total.currency)}</strong></div><div className="mt-2 flex justify-between text-sm"><span className="text-muted-foreground">Livraison estimée</span><strong>{authenticated ? money(total.shipping, total.currency) : "À confirmer"}</strong></div><div className="mt-3 flex justify-between border-t pt-3 text-sm"><strong>Total estimé</strong><strong className="text-primary">{money(total.subtotal + (authenticated ? total.shipping : 0), total.currency)}</strong></div></div>)}</div>
            {mixed && <p className="mt-3 text-sm text-destructive">Plusieurs devises sont présentes. Séparez les articles par devise pour passer une commande.</p>}
            <p className="mt-4 text-xs leading-5 text-muted-foreground"><Truck className="mr-1 inline h-4 w-4 text-primary" /> Les frais définitifs sont recalculés par boutique au moment de la commande.</p>
            <div className="mt-5 flex items-start gap-2 rounded-xl bg-muted/70 p-3 text-xs leading-5 text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> Les prix et stocks sont revérifiés côté serveur avant validation.</div>
            <Button asChild disabled={loading || lines.length === 0 || mixed || lines.some((line) => line.available === false)} className="mt-6 h-12 w-full rounded-full"><Link to="/marketplace/checkout">Passer à la caisse</Link></Button>
            <Button asChild variant="outline" className="mt-2 h-11 w-full rounded-full"><Link to="/marketplace">Continuer mes achats</Link></Button>
          </aside>
        </div>
      </div>
      <MarketplaceFooter />
    </main>
  );
}

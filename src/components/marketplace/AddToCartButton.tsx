import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export type MarketplaceGuestCartItem = {
  product_id: string;
  tenant_id: string | null;
  seller_id: string | null;
  title: string;
  price: number;
  currency: string;
  image: string;
  seller_name: string;
  seller_slug: string;
  source_type: string;
  shipping_fee: number;
  available_quantity: number | null;
  available: boolean;
};
const GUEST_CART_KEY = "eloogo_marketplace_guest_cart";

export function MarketplaceAddToCart({ productId, quantity = 1, compact = false, disabled = false, buyNow = false, cartItem }: {
  productId: string;
  quantity?: number;
  compact?: boolean;
  disabled?: boolean;
  buyNow?: boolean;
  cartItem: MarketplaceGuestCartItem;
}) {
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  async function add(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (disabled || busy) return;
    setBusy(true);
    try {
      const { data: session } = await supabase.auth.getUser();
      if (!session.user) {
        const current = JSON.parse(localStorage.getItem(GUEST_CART_KEY) || "[]") as Array<MarketplaceGuestCartItem & { quantity: number }>;
        const existing = current.find((item) => item.product_id === productId);
        const nextQuantity = Number(existing?.quantity ?? 0) + quantity;
        const availableQuantity = cartItem.available_quantity ?? existing?.available_quantity ?? null;
        if (!cartItem.available) {
          toast.error("Ce produit est actuellement indisponible.");
          return;
        }
        if (availableQuantity !== null && nextQuantity > availableQuantity) {
          toast.error("Stock disponible : " + availableQuantity + " unité(s).");
          return;
        }
        const next = [...current.filter((item) => item.product_id !== productId), {
          ...cartItem,
          product_id: productId,
          available_quantity: availableQuantity,
          quantity: nextQuantity,
        }];
        localStorage.setItem(GUEST_CART_KEY, JSON.stringify(next));
        window.dispatchEvent(new CustomEvent("eloogo:cart-updated"));
        toast.success("Produit ajouté au panier.", {
          action: { label: "Voir le panier", onClick: () => { void navigate({ to: "/marketplace/panier" }); } },
        });
        if (buyNow) await navigate({ to: "/marketplace/checkout" });
        return;
      }
      const { error } = await (supabase as any).rpc("marketplace_cart_add", { p_product: productId, p_quantity: quantity });
      if (error) throw error;
      window.dispatchEvent(new CustomEvent("eloogo:cart-updated"));
      toast.success("Produit ajouté au panier.", {
        action: { label: "Voir le panier", onClick: () => { void navigate({ to: "/marketplace/panier" }); } },
      });
      if (buyNow) await navigate({ to: "/marketplace/checkout" });
    } catch (error) {
      const message = String((error as any)?.message ?? "");
      toast.error(message.includes("insufficient_stock") ? "La quantité demandée n’est plus disponible." : message.includes("product_unavailable") ? "Ce produit n’est plus disponible." : "Impossible d’ajouter ce produit au panier. Réessayez.");
    } finally { setBusy(false); }
  }
  return <Button type="button" onClick={add} disabled={busy || disabled} size={compact ? "sm" : "default"} className={compact ? "marketplace-add-button rounded-full" : "marketplace-add-button h-11 w-full rounded-full"}><ShoppingCart className="mr-2 h-4 w-4" />{busy ? "Ajout…" : disabled ? "Indisponible" : compact ? "Ajouter" : "Ajouter au panier"}</Button>;
}

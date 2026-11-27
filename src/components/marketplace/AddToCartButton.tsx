import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export function MarketplaceAddToCart({ productId, quantity = 1, compact = false, disabled = false }: { productId: string; quantity?: number; compact?: boolean; disabled?: boolean }) {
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
        try {
          const current = JSON.parse(sessionStorage.getItem("eloogo_marketplace_pending_cart") || "[]") as Array<{ productId: string; quantity: number }>;
          const existing = current.find((item) => item.productId === productId);
          const next = [...current.filter((item) => item.productId !== productId), { productId, quantity: Number(existing?.quantity ?? 0) + quantity }];
          sessionStorage.setItem("eloogo_marketplace_pending_cart", JSON.stringify(next));
        } catch { /* Private browsing may disable session storage; login still remains available. */ }
        await navigate({ to: "/auth", search: { mode: "signin", next: "/marketplace/panier?resume=1" } });
        return;
      }
      const { error } = await (supabase as any).rpc("marketplace_cart_add", { p_product: productId, p_quantity: quantity });
      if (error) throw error;
      window.dispatchEvent(new CustomEvent("eloogo:cart-updated"));
      toast.success("Produit ajouté au panier.", {
        action: { label: "Voir le panier", onClick: () => { void navigate({ to: "/marketplace/panier" }); } },
      });
    } catch (error) {
      const message = String((error as any)?.message ?? "");
      toast.error(message.includes("insufficient_stock") ? "La quantité demandée n’est plus disponible." : message.includes("product_unavailable") ? "Ce produit n’est plus disponible." : "Impossible d’ajouter ce produit au panier. Réessayez.");
    } finally { setBusy(false); }
  }
  return <Button type="button" onClick={add} disabled={busy || disabled} size={compact ? "sm" : "default"} className={compact ? "marketplace-add-button rounded-full" : "marketplace-add-button h-11 w-full rounded-full"}><ShoppingCart className="mr-2 h-4 w-4" />{busy ? "Ajout…" : disabled ? "Indisponible" : compact ? "Ajouter" : "Ajouter au panier"}</Button>;
}

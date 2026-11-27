import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export function MarketplaceAddToCart({ productId, quantity = 1, compact = false }: { productId: string; quantity?: number; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  async function add(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    setBusy(true);
    try {
      const { data: session } = await supabase.auth.getUser();
      if (!session.user) {
        await navigate({ to: "/auth", search: { mode: "signup", next: "/marketplace/panier" } });
        return;
      }
      const { error } = await (supabase as any).rpc("marketplace_cart_add", { p_product: productId, p_quantity: quantity });
      if (error) throw error;
      toast.success("Produit ajouté au panier.");
    } catch {
      toast.error("Impossible d’ajouter ce produit au panier. Réessayez.");
    } finally { setBusy(false); }
  }
  return <Button type="button" onClick={add} disabled={busy} size={compact ? "sm" : "default"} className={compact ? "rounded-full" : "h-11 w-full rounded-full"}><ShoppingCart className="mr-2 h-4 w-4" />{busy ? "Ajout…" : compact ? "Ajouter" : "Ajouter au panier"}</Button>;
}

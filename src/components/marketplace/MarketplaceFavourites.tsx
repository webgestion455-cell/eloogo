import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Heart } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

type FavouriteTarget = { productId: string; tenantId: string | null; sellerId: string | null };
type FavouriteContextValue = {
  ids: Set<string>;
  busyIds: Set<string>;
  toggle: (target: FavouriteTarget) => Promise<boolean>;
};
const FavouriteContext = createContext<FavouriteContextValue | null>(null);

export function MarketplaceFavouritesProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [ids, setIds] = useState<Set<string>>(new Set());
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      setIds(new Set());
      return;
    }
    const { data, error } = await (supabase as any)
      .from("marketplace_favourites")
      .select("product_id")
      .eq("user_id", auth.user.id);
    if (!error) setIds(new Set((data ?? []).map((row: any) => String(row.product_id))));
  }, []);

  useEffect(() => {
    void refresh();
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session?.user) setIds(new Set());
      else void Promise.resolve().then(refresh);
    });
    return () => data.subscription.unsubscribe();
  }, [refresh]);

  const toggle = useCallback(async ({ productId, tenantId, sellerId }: FavouriteTarget) => {
    if (busyIds.has(productId)) return ids.has(productId);
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      const next = window.location.pathname + window.location.search;
      await navigate({ to: "/auth", search: { mode: "signin", next } });
      return false;
    }
    if ((!tenantId && !sellerId) || (tenantId && sellerId)) {
      toast.error("Ce produit ne peut pas être ajouté aux favoris.");
      return false;
    }
    setBusyIds((current) => new Set(current).add(productId));
    try {
      const { data: existing, error: lookupError } = await (supabase as any)
        .from("marketplace_favourites")
        .select("id")
        .eq("user_id", auth.user.id)
        .eq("product_id", productId)
        .maybeSingle();
      if (lookupError) throw lookupError;
      if (existing) {
        const { error } = await (supabase as any).from("marketplace_favourites").delete().eq("id", existing.id).eq("user_id", auth.user.id);
        if (error) throw error;
        setIds((current) => { const next = new Set(current); next.delete(productId); return next; });
        toast.success("Produit retiré de vos favoris.");
        return false;
      }
      const { error } = await (supabase as any).from("marketplace_favourites").insert({
        user_id: auth.user.id,
        product_id: productId,
        tenant_id: tenantId,
        seller_id: sellerId,
      });
      if (error) throw error;
      setIds((current) => new Set(current).add(productId));
      toast.success("Produit ajouté à vos favoris.");
      return true;
    } catch {
      toast.error("Impossible de mettre à jour vos favoris. Réessayez.");
      return ids.has(productId);
    } finally {
      setBusyIds((current) => { const next = new Set(current); next.delete(productId); return next; });
    }
  }, [busyIds, ids, navigate]);

  return <FavouriteContext.Provider value={{ ids, busyIds, toggle }}>{children}</FavouriteContext.Provider>;
}

export function useMarketplaceFavourites() {
  const value = useContext(FavouriteContext);
  if (!value) throw new Error("MarketplaceFavouritesProvider is required.");
  return value;
}

export function MarketplaceFavouriteButton({ productId, tenantId, sellerId, onToggle }: FavouriteTarget & { onToggle?: (saved: boolean) => void }) {
  const { ids, busyIds, toggle } = useMarketplaceFavourites();
  const saved = ids.has(productId);
  return (
    <button
      type="button"
      className="marketplace-favourite-button"
      aria-label={saved ? "Retirer des favoris" : "Ajouter aux favoris"}
      aria-pressed={saved}
      disabled={busyIds.has(productId)}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void toggle({ productId, tenantId, sellerId }).then((next) => onToggle?.(next));
      }}
    >
      <Heart className="h-4 w-4" fill={saved ? "currentColor" : "none"} strokeWidth={saved ? 2.4 : 1.8} />
    </button>
  );
}

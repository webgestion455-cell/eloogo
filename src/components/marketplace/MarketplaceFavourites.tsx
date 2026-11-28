import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Heart } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

type FavouriteTarget = { productId: string; tenantId: string | null; sellerId: string | null };
type StoredFavourite = FavouriteTarget;
type FavouriteContextValue = { ids: Set<string>; busyIds: Set<string>; toggle: (target: FavouriteTarget) => Promise<boolean> };
const FavouriteContext = createContext<FavouriteContextValue | null>(null);
const GUEST_FAVOURITES_KEY = "eloogo_marketplace_guest_favourites";

function readGuestFavourites(): StoredFavourite[] {
  try {
    const rows = JSON.parse(localStorage.getItem(GUEST_FAVOURITES_KEY) || "[]");
    if (!Array.isArray(rows)) return [];
    return rows.filter((row): row is StoredFavourite => Boolean(row && typeof row.productId === "string" && (row.tenantId === null || typeof row.tenantId === "string") && (row.sellerId === null || typeof row.sellerId === "string")));
  } catch { return []; }
}
function writeGuestFavourites(rows: StoredFavourite[]) {
  const unique = [...new Map(rows.map((row) => [row.productId, row])).values()];
  localStorage.setItem(GUEST_FAVOURITES_KEY, JSON.stringify(unique));
  window.dispatchEvent(new CustomEvent("eloogo:favourites-updated"));
}

export function MarketplaceFavouritesProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<Set<string>>(new Set());
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    const local = readGuestFavourites();
    const localIds = new Set(local.map((row) => row.productId));
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) { setIds(localIds); return; }

    const { data: saved, error } = await (supabase as any)
      .from("marketplace_favourites").select("product_id")
      .eq("user_id", auth.user.id);
    if (error) { setIds(localIds); return; }
    const remoteIds = new Set((saved ?? []).map((row: any) => String(row.product_id)));
    for (const row of local) {
      if (remoteIds.has(row.productId)) continue;
      if ((!row.tenantId && !row.sellerId) || (row.tenantId && row.sellerId)) continue;
      const { error: insertError } = await (supabase as any).from("marketplace_favourites").insert({
        user_id: auth.user.id, product_id: row.productId, tenant_id: row.tenantId, seller_id: row.sellerId,
      });
      if (!insertError) remoteIds.add(row.productId);
    }
    const remaining = local.filter((row) => !remoteIds.has(row.productId));
    if (remaining.length) localStorage.setItem(GUEST_FAVOURITES_KEY, JSON.stringify(remaining));
    else localStorage.removeItem(GUEST_FAVOURITES_KEY);
    setIds(remoteIds);
  }, []);

  useEffect(() => {
    void refresh();
    const { data } = supabase.auth.onAuthStateChange(() => { void Promise.resolve().then(refresh); });
    const onLocalChange = () => { if (!supabase.auth.getSession) return; void refresh(); };
    window.addEventListener("eloogo:favourites-updated", onLocalChange);
    return () => { data.subscription.unsubscribe(); window.removeEventListener("eloogo:favourites-updated", onLocalChange); };
  }, [refresh]);

  const toggle = useCallback(async ({ productId, tenantId, sellerId }: FavouriteTarget) => {
    if (busyIds.has(productId)) return ids.has(productId);
    if ((!tenantId && !sellerId) || (tenantId && sellerId)) {
      toast.error("Ce produit ne peut pas être ajouté aux favoris.");
      return ids.has(productId);
    }
    setBusyIds((current) => new Set(current).add(productId));
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) {
        const current = readGuestFavourites();
        const exists = current.some((row) => row.productId === productId);
        writeGuestFavourites(exists ? current.filter((row) => row.productId !== productId) : [...current, { productId, tenantId, sellerId }]);
        setIds((previous) => { const next = new Set(previous); if (exists) next.delete(productId); else next.add(productId); return next; });
        toast.success(exists ? "Produit retiré de vos favoris." : "Produit ajouté à vos favoris.");
        return !exists;
      }
      const { data: existing, error: lookupError } = await (supabase as any)
        .from("marketplace_favourites").select("id").eq("user_id", auth.user.id).eq("product_id", productId).maybeSingle();
      if (lookupError) throw lookupError;
      if (existing) {
        const { error } = await (supabase as any).from("marketplace_favourites").delete().eq("id", existing.id).eq("user_id", auth.user.id);
        if (error) throw error;
        setIds((current) => { const next = new Set(current); next.delete(productId); return next; });
        toast.success("Produit retiré de vos favoris.");
        return false;
      }
      const { error } = await (supabase as any).from("marketplace_favourites").insert({ user_id: auth.user.id, product_id: productId, tenant_id: tenantId, seller_id: sellerId });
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
  }, [busyIds, ids]);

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
  return <button type="button" className="marketplace-favourite-button" aria-label={saved ? "Retirer des favoris" : "Ajouter aux favoris"} aria-pressed={saved} disabled={busyIds.has(productId)} onClick={(event) => {
    event.preventDefault(); event.stopPropagation(); void toggle({ productId, tenantId, sellerId }).then((next) => onToggle?.(next));
  }}>
    <Heart className="h-4 w-4" fill={saved ? "currentColor" : "none"} strokeWidth={saved ? 2.4 : 1.8} />
  </button>;
}

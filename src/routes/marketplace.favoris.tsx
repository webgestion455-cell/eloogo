import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Heart, LogIn, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MarketplacePublicLayout } from "@/components/marketplace/MarketplaceLayouts";
import { MarketplaceProductCard } from "@/components/marketplace/MarketplaceProductCard";
import { MarketplaceFavouritesProvider } from "@/components/marketplace/MarketplaceFavourites";
import { getMarketplaceProductDetails } from "@/lib/marketplace.functions";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/marketplace/favoris")({
  head: () => ({ meta: [{ title: "Mes favoris — ElooGo Marketplace" }, { name: "robots", content: "noindex" }] }),
  component: MarketplaceFavouritesPage,
});

function MarketplaceFavouritesPage() {
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!auth.user) { if (live) { setSignedIn(false); setProducts([]); } return; }
        if (live) setSignedIn(true);
        const { data, error: queryError } = await (supabase as any)
          .from("marketplace_favourites")
          .select("product_id")
          .eq("user_id", auth.user.id)
          .order("created_at", { ascending: false });
        if (queryError) throw queryError;
        const details = await Promise.all((data ?? []).map((row: any) => getMarketplaceProductDetails({ data: { productId: String(row.product_id) } }).catch(() => null)));
        if (live) setProducts(details.filter(Boolean));
      } catch {
        if (live) setError(true);
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => { live = false; };
  }, []);

  return <MarketplaceFavouritesProvider>
    <MarketplacePublicLayout>
      <main className="min-h-[65vh] bg-background text-foreground">
        <div className="mx-auto max-w-7xl px-4 py-9 sm:px-6 sm:py-12">
          <p className="text-xs font-semibold uppercase tracking-[.16em] text-primary">Votre sélection personnelle</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Mes favoris</h1>
          <p className="mt-2 text-sm text-muted-foreground">Retrouvez ici les produits que vous avez enregistrés.</p>
          {loading ? <div className="mt-8 rounded-2xl border bg-card p-10 text-center text-sm text-muted-foreground">Chargement de vos favoris…</div>
            : error ? <div role="alert" className="mt-8 rounded-2xl border bg-card p-8 text-center"><p className="font-semibold">Vos favoris ne sont pas accessibles pour le moment.</p><p className="mt-2 text-sm text-muted-foreground">Réessayez dans quelques instants.</p></div>
            : !signedIn ? <div className="mt-8 rounded-3xl border bg-card px-6 py-12 text-center"><LogIn className="mx-auto h-9 w-9 text-primary" /><h2 className="mt-3 text-lg font-semibold">Connectez-vous pour retrouver vos favoris</h2><p className="mt-2 text-sm text-muted-foreground">Vos produits enregistrés sont associés à votre compte ElooGo.</p><Button asChild className="mt-5 rounded-full"><Link to="/auth" search={{ mode: "signin", next: "/marketplace/favoris" }}>Se connecter</Link></Button></div>
            : products.length ? <div className="marketplace-product-grid mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5">{products.map((product) => <MarketplaceProductCard key={product.id} product={product} />)}</div>
            : <div className="mt-8 rounded-3xl border border-dashed bg-card px-6 py-14 text-center"><Heart className="mx-auto h-10 w-10 text-muted-foreground/60" /><h2 className="mt-4 text-lg font-semibold">Aucun favori pour le moment</h2><p className="mt-2 text-sm text-muted-foreground">Utilisez le cœur sur une fiche produit pour enregistrer un article.</p><Button asChild className="mt-5 rounded-full"><Link to="/marketplace"><ShoppingBag className="mr-2 h-4 w-4" />Explorer le catalogue</Link></Button></div>}
        </div>
      </main>
    </MarketplacePublicLayout>
  </MarketplaceFavouritesProvider>;
}

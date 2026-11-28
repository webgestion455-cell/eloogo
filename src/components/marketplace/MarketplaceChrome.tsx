import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Search, ShoppingCart, Store, UserRound, ShoppingBag, ArrowRight, Heart } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export function MarketplaceHeader({ query = "", suggestions = [] }: { query?: string; suggestions?: string[] }) {
  const [cartCount, setCartCount] = useState(0);
  const [searchValue, setSearchValue] = useState(query);
  useEffect(() => setSearchValue(query), [query]);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const { data: auth } = await supabase.auth.getUser();
      let guestCount = 0;
      try { guestCount = (JSON.parse(localStorage.getItem("eloogo_marketplace_guest_cart") || "[]") as Array<{quantity:number}>).reduce((sum, line) => sum + Number(line.quantity || 0), 0); } catch { /* Ignore invalid local cart data. */ }
      if (!auth.user) { if (active) setCartCount(guestCount); return; }
      const { data } = await (supabase as any).rpc("marketplace_cart_get");
      if (active) setCartCount(guestCount + (data ?? []).reduce((sum: number, line: any) => sum + Number(line.quantity ?? 0), 0));
    };
    void refresh();
    const onCart = () => void refresh();
    window.addEventListener("eloogo:cart-updated", onCart);
    return () => { active = false; window.removeEventListener("eloogo:cart-updated", onCart); };
  }, []);
  return (
    <>
      <div className="marketplace-announcement"><span>Le commerce connecté, en toute simplicité</span><Link to="/marketplace/vendre">Ouvrir une boutique <ArrowRight className="h-3.5 w-3.5" /></Link></div>
      <header className="marketplace-global-header">
        <div className="marketplace-global-header-main">
          <Link to="/marketplace" className="marketplace-logo" aria-label="ElooGo Marketplace, accueil">
            <span className="marketplace-logo-mark"><ShoppingBag className="h-5 w-5" /></span>
            <span className="marketplace-logo-word">ElooGo <b>Marketplace</b></span>
          </Link>
          <form action="/marketplace" method="get" className="marketplace-global-search marketplace-search-desktop" role="search">
            <Search className="h-4 w-4" aria-hidden="true" />
            <input type="search" name="q" list="marketplace-search-suggestions" value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder="Rechercher un produit, une boutique…" aria-label="Rechercher dans le Marketplace" />
            <button type="submit">Rechercher</button>
          </form>
          <nav className="marketplace-global-actions" aria-label="Compte et achats">
            <Link to="/marketplace/vendeur" className="marketplace-header-link"><Store className="h-4 w-4" /><span>Espace vendeur</span></Link>
            <Link to="/marketplace/favoris" className="marketplace-header-link"><Heart className="h-4 w-4" /><span>Favoris</span></Link>
            <Link to="/marketplace/panier" className="marketplace-cart-link" aria-label={cartCount ? `Panier, ${cartCount} article(s)` : "Panier"}>
              <ShoppingCart className="h-5 w-5" /><span className="marketplace-cart-label">Panier</span>
              {cartCount > 0 && <span className="marketplace-cart-count">{cartCount > 99 ? "99+" : cartCount}</span>}
            </Link>
            <Link to="/marketplace/compte" className="marketplace-account-link"><UserRound className="h-4 w-4" /><span>Mon compte</span></Link>
          </nav>
        </div>
        <form action="/marketplace" method="get" className="marketplace-global-search marketplace-search-mobile" role="search">
          <Search className="h-4 w-4" aria-hidden="true" />
          <input type="search" name="q" list="marketplace-search-suggestions" value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder="Que recherchez-vous ?" aria-label="Rechercher dans le Marketplace" />
          <button type="submit" aria-label="Rechercher"><Search className="h-4 w-4" /></button>
        </form>
        {suggestions.length > 0 && <datalist id="marketplace-search-suggestions">{[...new Set(suggestions.filter(Boolean))].slice(0, 20).map((suggestion) => <option key={suggestion} value={suggestion} />)}</datalist>}
      </header>
      <nav className="marketplace-category-nav" aria-label="Navigation Marketplace">
        <div><Link to="/marketplace">Découvrir</Link><Link to="/marketplace#catalogue">Tous les produits</Link><Link to="/marketplace/vendre">Devenir vendeur</Link></div>
      </nav>
    </>
  );
}

export function MarketplaceFooter() {
  return (
    <>
      <footer className="marketplace-global-footer">
        <div className="marketplace-footer-grid">
          <div className="marketplace-footer-brand"><Link to="/marketplace" className="marketplace-logo"><span className="marketplace-logo-mark"><ShoppingBag className="h-5 w-5" /></span><span className="marketplace-logo-word">ElooGo <b>Marketplace</b></span></Link><p>Un espace de découverte et de commerce qui rassemble les boutiques du réseau ElooGo et accueille les vendeurs partenaires.</p></div>
          <div><h3>Découvrir</h3><Link to="/marketplace">Explorer les produits</Link><Link to="/marketplace/favoris">Mes favoris</Link><Link to="/marketplace/panier">Mon panier</Link></div>
          <div><h3>Vendre</h3><Link to="/marketplace/vendre">Ouvrir une boutique</Link><Link to="/marketplace/vendeur">Espace vendeur</Link></div>
          <div><h3>ElooGo</h3><Link to="/">Plateforme ElooGo</Link><Link to="/marketplace/compte">Mon compte</Link></div>
        </div>
        <div className="marketplace-footer-bottom"><span>© {new Date().getFullYear()} ElooGo. Tous droits réservés.</span><span>Le commerce connecté.</span></div>
      </footer>
      <nav className="marketplace-bottom-nav" aria-label="Navigation rapide">
        <Link to="/marketplace"><ShoppingBag className="h-5 w-5" /><span>Découvrir</span></Link>
        <Link to="/marketplace/favoris"><Heart className="h-5 w-5" /><span>Favoris</span></Link>
        <Link to="/marketplace/panier"><ShoppingCart className="h-5 w-5" /><span>Panier</span></Link>
        <Link to="/marketplace/vendre"><Store className="h-5 w-5" /><span>Vendre</span></Link>
        <Link to="/marketplace/compte"><UserRound className="h-5 w-5" /><span>Compte</span></Link>
      </nav>
    </>
  );
}

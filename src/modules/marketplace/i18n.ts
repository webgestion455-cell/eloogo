import type { MarketplaceLocale } from "./domain";
export const marketplaceMessages = {
  fr: {
    marketplace: "Marketplace", search: "Rechercher des produits", categories: "Catégories",
    stores: "Boutiques", addToCart: "Ajouter au panier", buyNow: "Acheter maintenant",
    cart: "Panier", checkout: "Finaliser la commande", guestCheckout: "Continuer sans compte",
    signIn: "Se connecter", sellerSpace: "Espace vendeur", createStore: "Créer ma boutique",
    pendingReview: "En attente de vérification", outOfStock: "Rupture de stock",
    unavailableCountry: "Les achats ne sont pas encore disponibles dans ce pays.",
    orderTracking: "Suivi de commande",
  },
  en: {
    marketplace: "Marketplace", search: "Search products", categories: "Categories",
    stores: "Stores", addToCart: "Add to cart", buyNow: "Buy now",
    cart: "Cart", checkout: "Checkout", guestCheckout: "Continue as guest",
    signIn: "Sign in", sellerSpace: "Seller dashboard", createStore: "Create my store",
    pendingReview: "Pending verification", outOfStock: "Out of stock",
    unavailableCountry: "Shopping is not available in this country yet.",
    orderTracking: "Order tracking",
  },
} as const;
export type MarketplaceMessageKey = keyof typeof marketplaceMessages.fr;
export function getMarketplaceMessages(locale: MarketplaceLocale) { return marketplaceMessages[locale]; }
export function translateMarketplaceMessage(locale: MarketplaceLocale, key: MarketplaceMessageKey) {
  return marketplaceMessages[locale][key];
}

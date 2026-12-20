import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { shopApi, type CartState } from "./api";
import { LANGUAGES, effectiveLang, translate, type DictKey, type ShopLang } from "./languages";

const LANG_KEY = "eloogo_shop_lang";
const EMPTY_CART: CartState = { items: [], subtotalMinor: "0", currency: null };

type ShopContextValue = {
  langCode: string;
  lang: ShopLang;
  bcp47: string;
  setLangCode: (code: string) => void;
  t: (key: DictKey, vars?: Record<string, string | number>) => string;
  cart: CartState;
  cartCount: number;
  cartLoading: boolean;
  refreshCart: () => Promise<void>;
  addToCart: (variantId: string, quantity: number, currency: string) => Promise<void>;
  setLineQuantity: (variantId: string, quantity: number, currency: string) => Promise<void>;
  removeLine: (itemId: string) => Promise<void>;
};

const ShopContext = createContext<ShopContextValue | null>(null);

export function ShopProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [langCode, setLangState] = useState("fr");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LANG_KEY);
      if (saved && LANGUAGES.some((l) => l.code === saved)) setLangState(saved);
    } catch {
      // Storage can be blocked; French stays the default.
    }
  }, []);

  const lang = effectiveLang(langCode);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLangCode = useCallback((code: string) => {
    setLangState(code);
    try {
      window.localStorage.setItem(LANG_KEY, code);
    } catch {
      /* ignore */
    }
  }, []);

  const cartQuery = useQuery({
    queryKey: ["shop-cart"],
    queryFn: () => shopApi.cart(),
    staleTime: 5_000,
  });
  const cart: CartState = cartQuery.data ?? EMPTY_CART;

  const refreshCart = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["shop-cart"] });
  }, [queryClient]);

  const setLineQuantity = useCallback(
    async (variantId: string, quantity: number, currency: string) => {
      await shopApi.setCartItem(variantId, quantity, currency);
      await refreshCart();
    },
    [refreshCart],
  );

  const addToCart = useCallback(
    async (variantId: string, quantity: number, currency: string) => {
      const fresh = await shopApi.cart();
      const current = fresh.items.find((item) => item.variantId === variantId)?.quantity ?? 0;
      await shopApi.setCartItem(variantId, current + quantity, currency);
      await refreshCart();
    },
    [refreshCart],
  );

  const removeLine = useCallback(
    async (itemId: string) => {
      await shopApi.removeCartItem(itemId);
      await refreshCart();
    },
    [refreshCart],
  );

  const value = useMemo<ShopContextValue>(
    () => ({
      langCode,
      lang,
      bcp47: LANGUAGES.find((l) => l.code === lang)?.bcp47 ?? "fr-FR",
      setLangCode,
      t: (key, vars) => translate(lang, key, vars),
      cart,
      cartCount: cart.items.reduce((sum, item) => sum + item.quantity, 0),
      cartLoading: cartQuery.isLoading,
      refreshCart,
      addToCart,
      setLineQuantity,
      removeLine,
    }),
    [
      langCode,
      lang,
      setLangCode,
      cart,
      cartQuery.isLoading,
      refreshCart,
      addToCart,
      setLineQuantity,
      removeLine,
    ],
  );

  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

export function useShop(): ShopContextValue {
  const ctx = useContext(ShopContext);
  if (!ctx) throw new Error("useShop must be used inside <ShopProvider>");
  return ctx;
}

export const LAST_ORDER_KEY = "eloogo_shop_last_order";
export function rememberOrder(orderNumber: string) {
  try {
    window.localStorage.setItem(LAST_ORDER_KEY, orderNumber);
  } catch {
    /* ignore */
  }
}
export function lastOrder(): string | null {
  try {
    return window.localStorage.getItem(LAST_ORDER_KEY);
  } catch {
    return null;
  }
}

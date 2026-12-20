import { supabase } from "@/integrations/supabase/client";
import { marketplaceGuestToken } from "@/modules/marketplace/guest";

export type ShopMedia = {
  id: string;
  object_key: string;
  media_type: string;
  alt_text: string | null;
  sort_order: number | null;
  url: string | null;
};
export type ShopVariant = {
  id: string;
  sku: string | null;
  title: string | null;
  price_minor: number | string;
  active: boolean;
  inventory:
    | { quantity_available: number; quantity_reserved: number }
    | Array<{ quantity_available: number; quantity_reserved: number }>
    | null;
};
export type ShopStore = {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  country_code: string;
};
export type ShopProduct = {
  id: string;
  slug: string;
  title: string;
  short_description: string | null;
  description: string | null;
  brand: string | null;
  currency: string;
  price_minor: number | string;
  compare_at_price_minor: number | string | null;
  condition: string | null;
  category_id: string | null;
  media: ShopMedia[];
  variants: ShopVariant[];
  store: ShopStore;
};
export type ShopCategory = {
  id: string;
  parent_id: string | null;
  slug: string;
  name_en: string | null;
  name_fr: string | null;
  sort_order: number | null;
  image_url: string | null;
};
export type CartLine = {
  id: string;
  variantId: string;
  quantity: number;
  productId: string | null;
  productSlug: string | null;
  productTitle: string;
  imageUrl: string | null;
  variantTitle: string | null;
  storeName: string | null;
  unitPriceMinor: string;
  lineTotalMinor: string;
  currency: string;
  available: boolean;
  stockAvailable: number;
};
export type CartState = { items: CartLine[]; subtotalMinor: string; currency: string | null };

export class ShopApiError extends Error {
  constructor(
    public code: string,
    public status: number,
  ) {
    super(code);
  }
}

async function identityHeaders(): Promise<Record<string, string>> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) return { Authorization: `Bearer ${token}` };
  } catch {
    // Fall back to the guest identity when the auth client is unavailable.
  }
  return { "x-marketplace-guest-token": marketplaceGuestToken() };
}

async function call<T>(path: string, init: RequestInit = {}, withIdentity = false): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body) headers.set("Content-Type", "application/json");
  if (withIdentity)
    for (const [key, value] of Object.entries(await identityHeaders())) headers.set(key, value);
  const response = await fetch(path, { ...init, headers });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok)
    throw new ShopApiError(
      typeof payload["error"] === "string" ? (payload["error"] as string) : "REQUEST_FAILED",
      response.status,
    );
  return payload as T;
}

export function stockOf(variant: ShopVariant): number {
  const inv = Array.isArray(variant.inventory) ? variant.inventory[0] : variant.inventory;
  return Math.max(0, Number(inv?.quantity_available ?? 0) - Number(inv?.quantity_reserved ?? 0));
}
export function productImages(product: Pick<ShopProduct, "media">): ShopMedia[] {
  return (product.media ?? [])
    .filter((m) => m.media_type === "image" && m.url)
    .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0));
}
export function lowestPrice(product: ShopProduct): number {
  const prices = product.variants.filter((v) => v.active).map((v) => Number(v.price_minor));
  return prices.length ? Math.min(...prices) : Number(product.price_minor);
}

export const shopApi = {
  products: (
    params: {
      q?: string;
      category?: string;
      country?: string;
      limit?: number;
      offset?: number;
    } = {},
  ) => {
    const search = new URLSearchParams();
    if (params.q) search.set("q", params.q);
    if (params.category) search.set("category", params.category);
    if (params.country) search.set("country", params.country);
    search.set("limit", String(params.limit ?? 24));
    search.set("offset", String(params.offset ?? 0));
    return call<{ items: ShopProduct[]; total: number; limit: number; offset: number }>(
      `/api/marketplace/products?${search}`,
    );
  },
  product: (id: string) =>
    call<{ product: ShopProduct }>(`/api/marketplace/products/${encodeURIComponent(id)}`).then(
      (r) => r.product,
    ),
  categories: () =>
    call<{ items: ShopCategory[] }>("/api/marketplace/categories").then((r) => r.items),
  store: (slug: string) =>
    call<{ store: ShopStore & { seller?: { display_name?: string } }; products: ShopProduct[] }>(
      `/api/marketplace/stores/${encodeURIComponent(slug)}`,
    ),
  cart: () =>
    call<{ items: CartLine[]; subtotalMinor: string; currency: string | null }>(
      "/api/marketplace/cart",
      {},
      true,
    ).catch((error) => {
      if (error instanceof ShopApiError && error.status === 401)
        return { items: [], subtotalMinor: "0", currency: null };
      throw error;
    }),
  setCartItem: (variantId: string, quantity: number, currency: string) =>
    call<{ cartId: string }>(
      "/api/marketplace/cart/items",
      { method: "PUT", body: JSON.stringify({ variantId, quantity, currency }) },
      true,
    ),
  removeCartItem: (itemId: string) =>
    call<{ removed: boolean }>(
      `/api/marketplace/cart/items/${encodeURIComponent(itemId)}`,
      { method: "DELETE" },
      true,
    ),
  checkout: (body: unknown) =>
    call<{ order: CheckoutResult }>(
      "/api/marketplace/checkout",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ).then((r) => r.order),
  order: (orderNumber: string) =>
    call<{ order: ShopOrder }>(
      `/api/marketplace/orders/${encodeURIComponent(orderNumber)}`,
      {},
      true,
    ).then((r) => r.order),
  retryPayment: (orderNumber: string) =>
    call<{ order_number: string; status: string; checkout_url: string | null }>(
      `/api/marketplace/orders/${encodeURIComponent(orderNumber)}/payment`,
      { method: "POST" },
      true,
    ),
  delivery: (orderNumber: string) =>
    call<DeliveryState>(
      `/api/marketplace/orders/${encodeURIComponent(orderNumber)}/delivery`,
      {},
      true,
    ),
  confirmReceipt: (orderNumber: string, sellerOrderId: string) =>
    call<{ delivery: unknown }>(
      `/api/marketplace/orders/${encodeURIComponent(orderNumber)}/delivery`,
      { method: "POST", body: JSON.stringify({ sellerOrderId }) },
      true,
    ),
  openDispute: (body: {
    orderNumber: string;
    sellerOrderId: string;
    reasonCode: string;
    description: string;
  }) =>
    call<{ dispute: unknown }>(
      "/api/marketplace/disputes",
      { method: "POST", body: JSON.stringify({ role: "buyer", ...body }) },
      true,
    ),
  postDispute: (
    disputeId: string,
    body: {
      role: "buyer" | "seller" | "admin";
      orderNumber?: string;
      message: string;
      evidenceUrl?: string;
      newStatus?: string;
    },
  ) =>
    call<{ dispute: unknown }>(
      `/api/marketplace/disputes/${encodeURIComponent(disputeId)}/events`,
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),
  adminDisputes: () => call<AdminDisputeCenter>("/api/marketplace/admin/disputes", {}, true),
  resolveDispute: (disputeId: string, outcome: "release" | "refund", note: string) =>
    call<{ dispute: unknown }>(
      "/api/marketplace/admin/disputes",
      { method: "POST", body: JSON.stringify({ disputeId, outcome, note }) },
      true,
    ),
  verifyDeliveryCode: (sellerOrderId: string, code: string) =>
    call<{ delivery: unknown }>(
      "/api/marketplace/seller/delivery-code",
      { method: "POST", body: JSON.stringify({ sellerOrderId, code }) },
      true,
    ),
  sellerWorkspace: () =>
    call<{
      orders: Array<{
        id: string;
        status: string;
        subtotal_minor: number | string;
        currency: string;
        items: Array<{ id: string; product_title_snapshot: string; quantity: number }>;
      }>;
    }>("/api/marketplace/seller/workspace", {}, true),
  addressSuggestions: (q: string, country: string) =>
    call<{ suggestions: AddressSuggestion[] }>(
      `/api/marketplace/address-suggestions?q=${encodeURIComponent(q)}&country=${country}`,
    ).then((r) => r.suggestions),
};

export type DisputeEvent = {
  id: string;
  actor_role: string;
  kind: string;
  message: string;
  evidence_url: string | null;
  created_at: string;
};
export type ShopDispute = {
  id: string;
  seller_order_id: string;
  reason_code: string;
  description: string;
  status: string;
  resolution_note: string | null;
  created_at: string;
  resolved_at: string | null;
  events: DisputeEvent[];
};
export type DeliveryState = {
  codeConfigured: boolean;
  sellerOrders: Array<{
    id: string;
    status: string;
    code: string | null;
    confirmation: {
      method: string;
      proof_at: string;
      contest_until: string | null;
      finalized_at: string | null;
      finalized_method: string | null;
    } | null;
    disputes: ShopDispute[];
  }>;
};
export type AdminDispute = ShopDispute & {
  opened_by_role: string;
  order:
    | {
        order_number: string;
        buyer_email: string;
        currency: string;
        grand_total_minor: number | string;
      }
    | {
        order_number: string;
        buyer_email: string;
        currency: string;
        grand_total_minor: number | string;
      }[]
    | null;
};
export type AdminDisputeCenter = {
  summary: {
    activeDisputes: number;
    awaitingContestWindow: number;
    heldFundsMinor: string;
    currency: string;
  };
  disputes: AdminDispute[];
};
export type AddressSuggestion = {
  label: string;
  line1: string;
  city: string;
  region: string;
  postalCode: string;
  countryCode: string;
  latitude: number;
  longitude: number;
};
export type CheckoutResult = {
  order_id: string;
  order_number: string;
  status: string;
  grand_total_minor: number | string;
  currency: string;
  payment_provider: string;
  checkout_url: string | null;
  payment_error?: string;
};
export type ShopOrder = {
  id: string;
  order_number: string;
  buyer_email: string;
  currency: string;
  subtotal_minor: number | string;
  shipping_total_minor: number | string;
  grand_total_minor: number | string;
  status: string;
  placed_at: string | null;
  shipping_address: Record<string, unknown> | null;
  receipt:
    | Array<{ receipt_number: string; issued_at: string }>
    | { receipt_number: string; issued_at: string }
    | null;
  seller_orders: Array<{
    id: string;
    status: string;
    store: { name: string } | Array<{ name: string }> | null;
    items: Array<{
      id: string;
      product_title_snapshot: string;
      quantity: number;
      unit_price_minor: number | string;
      line_total_minor: number | string;
    }>;
    shipment: ShopShipment | ShopShipment[] | null;
  }>;
};
export type ShopShipment = {
  id: string;
  status: string;
  carrier_code: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  events: Array<{
    event_code: string;
    event_label: string;
    event_at: string;
    location: string | null;
  }>;
};
export const one = <T>(value: T | T[] | null | undefined): T | null =>
  Array.isArray(value) ? (value[0] ?? null) : (value ?? null);

const MESSAGES: Record<string, { fr: string; en: string }> = {
  MARKETPLACE_INSUFFICIENT_STOCK: {
    fr: "Stock insuffisant pour cette quantité.",
    en: "Not enough stock for this quantity.",
  },
  MARKETPLACE_PRODUCT_UNAVAILABLE: {
    fr: "Ce produit n’est plus disponible.",
    en: "This product is no longer available.",
  },
  MARKETPLACE_CART_CURRENCY_MISMATCH: {
    fr: "Votre panier contient une autre devise.",
    en: "Your cart uses a different currency.",
  },
  MARKETPLACE_CART_EMPTY: { fr: "Votre panier est vide.", en: "Your cart is empty." },
  MARKETPLACE_CHECKOUT_COUNTRY_CLOSED: {
    fr: "Les commandes ne sont pas encore ouvertes dans ce pays.",
    en: "Orders are not open in this country yet.",
  },
  MARKETPLACE_PAYMENT_PROVIDER_NOT_CONFIGURED: {
    fr: "Le paiement en ligne est momentanément indisponible. Réessayez plus tard.",
    en: "Online payment is temporarily unavailable. Please try again later.",
  },
  MARKETPLACE_PHONE_INVALID: {
    fr: "Ce numéro de téléphone ne correspond pas au pays choisi.",
    en: "This phone number does not match the selected country.",
  },
  MARKETPLACE_SHIPPING_RATE_MISSING: {
    fr: "La livraison n’est pas encore disponible pour cette adresse.",
    en: "Delivery is not available for this address yet.",
  },
  MARKETPLACE_SHIPPING_ORIGIN_MISSING: {
    fr: "Le vendeur n’a pas encore configuré sa livraison.",
    en: "The seller has not configured delivery yet.",
  },
  MARKETPLACE_SHIPPING_ROUTE_UNAVAILABLE: {
    fr: "Impossible de calculer la livraison pour cette adresse.",
    en: "Delivery could not be calculated for this address.",
  },
  MARKETPLACE_SHIPPING_DESTINATION_INVALID: {
    fr: "Adresse de livraison invalide.",
    en: "Invalid delivery address.",
  },
  MARKETPLACE_BUYER_EMAIL_MISMATCH: {
    fr: "L’e-mail doit correspondre à votre compte.",
    en: "The email must match your account.",
  },
  MARKETPLACE_COMMISSION_NOT_CONFIGURED: {
    fr: "Cette boutique n’est pas encore prête à vendre.",
    en: "This store is not ready to sell yet.",
  },
  MARKETPLACE_DELIVERY_CODE_INVALID: { fr: "Code incorrect.", en: "Wrong code." },
  MARKETPLACE_DELIVERY_CODE_LOCKED: {
    fr: "Trop d’essais. Réessayez dans 30 minutes.",
    en: "Too many attempts. Try again in 30 minutes.",
  },
  MARKETPLACE_DELIVERY_CODE_ALREADY_USED: {
    fr: "Ce code a déjà été utilisé.",
    en: "This code has already been used.",
  },
  MARKETPLACE_DELIVERY_CODE_NOT_CONFIGURED: {
    fr: "Le code de livraison n’est pas encore activé.",
    en: "Delivery codes are not enabled yet.",
  },
  MARKETPLACE_DELIVERY_ORDER_NOT_SHIPPED: {
    fr: "Cette commande n’est pas en cours de livraison.",
    en: "This order is not out for delivery.",
  },
  MARKETPLACE_DELIVERY_OPEN_DISPUTE: {
    fr: "Un litige est ouvert sur cette commande.",
    en: "A dispute is open on this order.",
  },
  MARKETPLACE_DISPUTE_ORDER_NOT_ELIGIBLE: {
    fr: "Cette commande ne peut plus faire l’objet d’un litige.",
    en: "This order can no longer be disputed.",
  },
  MARKETPLACE_DISPUTE_ALREADY_OPEN: {
    fr: "Un litige est déjà ouvert.",
    en: "A dispute is already open.",
  },
  MARKETPLACE_DISPUTE_CLOSED: { fr: "Ce litige est clos.", en: "This dispute is closed." },
  MARKETPLACE_DISPUTE_DECISION_NOTE_REQUIRED: {
    fr: "La décision doit être motivée (20 caractères minimum).",
    en: "The decision must be justified (20 characters minimum).",
  },
  MARKETPLACE_ADMIN_FORBIDDEN: {
    fr: "Accès réservé aux administrateurs.",
    en: "Administrators only.",
  },
  MARKETPLACE_AUTH_REQUIRED: { fr: "Connexion requise.", en: "Sign-in required." },
  MARKETPLACE_COLLECTION_MODE_NOT_READY: {
    fr: "Cette boutique n’est pas encore prête à encaisser.",
    en: "This store is not ready to take payments yet.",
  },
};
export function describeError(error: unknown, lang: "fr" | "en"): string {
  const code =
    error instanceof ShopApiError ? error.code : error instanceof Error ? error.message : "";
  const entry =
    MESSAGES[code] ??
    Object.entries(MESSAGES).find(([key]) => code.includes(key.replace("MARKETPLACE_", "")))?.[1];
  if (entry) return entry[lang];
  return lang === "fr"
    ? "Une erreur est survenue. Réessayez dans un instant."
    : "Something went wrong. Please try again shortly.";
}

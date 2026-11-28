import type { MarketplaceCheckoutMode, MarketplaceLocale } from "./domain";

export const MARKETPLACE_DEFAULT_LOCALE: MarketplaceLocale = "fr";

export const MARKETPLACE_SUPPORTED_LOCALES: readonly MarketplaceLocale[] = ["fr", "en"];

export const MARKETPLACE_CHECKOUT_MODE: MarketplaceCheckoutMode = {
  allowAuthenticatedBuyer: true,
  allowGuestBuyer: true,
};

/**
 * Global-by-design, staged-by-operation.
 * Country activation is decided from persisted readiness gates, never from
 * this default configuration alone.
 */
export const MARKETPLACE_LAUNCH_POLICY = {
  scope: "global",
  activation: "staged",
  requiredCountryReadiness: [
    "paymentsReady",
    "sellerPayoutsReady",
    "shippingReady",
    "complianceReviewed",
  ] as const,
  shipping: {
    sellerManaged: true,
    partnerCarrier: true,
    platformManaged: false,
  },
  commissionModel: "category" as const,
} as const;

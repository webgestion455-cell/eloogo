/**
 * ElooGo Marketplace domain contracts.
 *
 * This module is intentionally independent from tenant-sector commerce.
 * Monetary values are integer minor units and every amount carries its currency.
 */

export type MarketplaceSellerKind = "individual" | "professional" | "business";
export type MarketplaceLocale = "fr" | "en";
export type MarketplaceProductStatus = "draft" | "pending_review" | "published" | "suspended" | "archived";
export type MarketplaceOrderStatus =
  | "pending_payment"
  | "paid"
  | "confirmed"
  | "preparing"
  | "shipped"
  | "in_transit"
  | "delivered"
  | "cancelled"
  | "return_requested"
  | "partially_refunded"
  | "refunded"
  | "disputed";

export interface MarketplaceMoney {
  /** Integer amount in the currency's minor unit. Never use floating point. */
  amountMinor: number;
  currency: string;
}

export interface MarketplaceCommissionRule {
  categoryId: string;
  /** Basis points: 800 = 8%. */
  rateBps: number;
  effectiveFrom: string;
  effectiveUntil?: string;
  enabled: boolean;
}

export interface MarketplaceCommissionSnapshot {
  categoryId: string;
  rateBps: number;
  baseAmountMinor: number;
  commissionAmountMinor: number;
  sellerAmountBeforeExternalFeesMinor: number;
  currency: string;
  ruleEffectiveFrom: string;
}

export interface MarketplaceCheckoutMode {
  allowAuthenticatedBuyer: true;
  allowGuestBuyer: true;
}

export interface MarketplaceCountryAvailability {
  countryCode: string;
  enabled: boolean;
  paymentsReady: boolean;
  sellerPayoutsReady: boolean;
  shippingReady: boolean;
  complianceReviewed: boolean;
}

/**
 * A country is commercially open only when every operational gate is true.
 * This prevents the global catalogue from implying unsupported checkout.
 */
export function isMarketplaceCountryOpen(country: MarketplaceCountryAvailability): boolean {
  return country.enabled
    && country.paymentsReady
    && country.sellerPayoutsReady
    && country.shippingReady
    && country.complianceReviewed;
}

/**
 * Calculates a commission with integer arithmetic and half-up rounding.
 * The supplied rule must already have been selected and frozen for the sale.
 */
export function calculateMarketplaceCommission(input: {
  baseAmountMinor: number;
  currency: string;
  rule: Pick<MarketplaceCommissionRule, "categoryId" | "rateBps" | "effectiveFrom">;
}): MarketplaceCommissionSnapshot {
  const { baseAmountMinor, currency, rule } = input;
  if (!Number.isSafeInteger(baseAmountMinor) || baseAmountMinor < 0) {
    throw new RangeError("baseAmountMinor must be a non-negative safe integer");
  }
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new TypeError("currency must be a three-letter uppercase ISO code");
  }
  if (!Number.isInteger(rule.rateBps) || rule.rateBps < 0 || rule.rateBps > 10_000) {
    throw new RangeError("rateBps must be an integer between 0 and 10000");
  }

  const numerator = BigInt(baseAmountMinor) * BigInt(rule.rateBps);
  const commission = Number((numerator + 5_000n) / 10_000n);
  if (!Number.isSafeInteger(commission) || commission > baseAmountMinor) {
    throw new RangeError("calculated commission is outside the supported monetary range");
  }

  return {
    categoryId: rule.categoryId,
    rateBps: rule.rateBps,
    baseAmountMinor,
    commissionAmountMinor: commission,
    sellerAmountBeforeExternalFeesMinor: baseAmountMinor - commission,
    currency,
    ruleEffectiveFrom: rule.effectiveFrom,
  };
}

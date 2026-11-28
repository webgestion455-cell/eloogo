import type { MarketplaceMoney } from "./domain";
const ISO_CURRENCY = /^[A-Z]{3}$/;
export function createMarketplaceMoney(amountMinor: number, currency: string): MarketplaceMoney {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) throw new RangeError("Invalid minor-unit amount");
  if (!ISO_CURRENCY.test(currency)) throw new TypeError("Invalid ISO currency code");
  return { amountMinor, currency };
}
export function formatMarketplaceMoney(money: MarketplaceMoney, locale: string): string {
  if (!Number.isSafeInteger(money.amountMinor) || money.amountMinor < 0) throw new RangeError("Invalid amount");
  if (!ISO_CURRENCY.test(money.currency)) throw new TypeError("Invalid ISO currency code");
  const digits = new Intl.NumberFormat(locale, { style: "currency", currency: money.currency })
    .resolvedOptions().maximumFractionDigits;
  return new Intl.NumberFormat(locale, {
    style: "currency", currency: money.currency,
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(money.amountMinor / (10 ** digits));
}

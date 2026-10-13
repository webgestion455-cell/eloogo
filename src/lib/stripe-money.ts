const ZERO_DECIMAL_CURRENCIES = new Set([
  "BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA",
  "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF",
]);

/** Convert a major-unit price into Stripe's currency-specific integer amount. */
export function toStripeMinorUnits(amount: number, currency: string): number {
  const code = currency.trim().toUpperCase();
  if (!Number.isFinite(amount) || amount < 0 || !/^[A-Z]{3}$/.test(code)) {
    throw new Error("invalid_amount");
  }
  const value = Math.round(amount * (ZERO_DECIMAL_CURRENCIES.has(code) ? 1 : 100));
  if (!Number.isSafeInteger(value)) throw new Error("invalid_amount");
  return value;
}

/** Convert an amount returned by Stripe into a major-unit invoice amount. */
export function fromStripeMinorUnits(amount: number, currency: string): number {
  const code = currency.trim().toUpperCase();
  if (!Number.isFinite(amount) || !/^[A-Z]{3}$/.test(code)) {
    throw new Error("invalid_amount");
  }
  return amount / (ZERO_DECIMAL_CURRENCIES.has(code) ? 1 : 100);
}

/** Pure helpers for the Super Admin's operational monitoring view. */
export function isFailedInvoiceStatus(status: unknown): boolean {
  return /failed|échou|uncollectible|impay/i.test(String(status ?? ""));
}

export function isPaymentFailureEvent(type: unknown): boolean {
  return /payment_failed|payment\.failed|async_payment_failed|invoice\.payment_failed/i.test(String(type ?? ""));
}

export function isSensitivePlatformAction(action: unknown): boolean {
  return /delete|suspend|ban|payout|payment|security|role|refund|admin/i.test(String(action ?? ""));
}

export function isStalePending(createdAt: unknown, hours = 24, now = Date.now()): boolean {
  const timestamp = typeof createdAt === "string" ? Date.parse(createdAt) : Number.NaN;
  return Number.isFinite(timestamp) && now - timestamp >= hours * 60 * 60 * 1000;
}

export function isDomainAtRisk(status: unknown, expiresAt: unknown, now = Date.now()): boolean {
  const state = String(status ?? "").toLowerCase();
  if (/failed|error|invalid|expired|unverified|pending|suspend/.test(state)) return true;
  if (typeof expiresAt !== "string" || !expiresAt) return false;
  const expiry = Date.parse(expiresAt);
  return Number.isFinite(expiry) && expiry <= now + 30 * 24 * 60 * 60 * 1000;
}

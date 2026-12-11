/** Accept only known same-origin ElooGo retry destinations. */
export function safePaymentRetryPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 600 || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  if (/^\/app\/[a-z0-9-]+\/billing\?plan=(?:pro|business)&cycle=(?:monthly|yearly)$/.test(value)) return value;
  if (/^\/app\/[a-z0-9-]+\/domains_\/checkout\?domain=[a-z0-9.-]{3,253}$/.test(value)) return value;
  if (/^\/app\/[a-z0-9-]+\/live-messages$/.test(value)) return value;
  if (value === "/investrade" || value === "/investrade?view=deposit") return value;
  if (/^\/marketplace\/commande\/[0-9a-f-]{36}$/i.test(value)) return value;
  return null;
}

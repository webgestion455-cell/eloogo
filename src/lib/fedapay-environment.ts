export const FEDAPAY_LIVE_API = "https://api.fedapay.com";
export const FEDAPAY_SANDBOX_API = "https://sandbox-api.fedapay.com";

/**
 * Prefer an explicit valid mode; if it is missing/blank, infer the mode from the
 * API key prefix. This keeps subscription checkout consistent with order checkout.
 */
export function resolveFedaPayBase(configuredMode: string | undefined, secretKey: string): string {
  const mode = configuredMode?.trim().toLowerCase();
  if (mode === "live") return FEDAPAY_LIVE_API;
  if (mode === "sandbox") return FEDAPAY_SANDBOX_API;
  return secretKey.startsWith("sk_live") ? FEDAPAY_LIVE_API : FEDAPAY_SANDBOX_API;
}

export const FEDAPAY_LIVE_API = "https://api.fedapay.com";
export const FEDAPAY_SANDBOX_API = "https://sandbox-api.fedapay.com";

/**
 * FedaPay keys are environment-bound. Prefer the mode encoded in a recognizable
 * key prefix so a stale FEDAPAY_ENV setting cannot send a sandbox key to live
 * (or a live key to sandbox). Use the explicit setting only for legacy key formats.
 */
/** A live key prefix takes precedence over stale dashboard mode labels. Legacy keys require an explicit live mode. */
export function isFedaPayLiveConfiguration(configuredMode: string | undefined, secretKey: string): boolean {
  const key = secretKey.trim();
  const keyPrefix = key.match(/^sk_(live|sandbox|test)(?:_|$)/i)?.[1]?.toLowerCase();
  if (keyPrefix) return keyPrefix === "live";
  const mode = configuredMode?.trim().toLowerCase();
  return ["live", "production", "prod"].includes(mode ?? "");
}

export function resolveFedaPayBase(configuredMode: string | undefined, secretKey: string): string {
  const keyPrefix = secretKey.trim().match(/^sk_(live|sandbox|test)(?:_|$)/i)?.[1]?.toLowerCase();
  if (keyPrefix === "live") return FEDAPAY_LIVE_API;
  if (keyPrefix === "sandbox" || keyPrefix === "test") return FEDAPAY_SANDBOX_API;

  const mode = configuredMode?.trim().toLowerCase();
  if (["live", "production", "prod"].includes(mode ?? "")) return FEDAPAY_LIVE_API;
  if (["sandbox", "test", "staging"].includes(mode ?? "")) return FEDAPAY_SANDBOX_API;
  return FEDAPAY_SANDBOX_API;
}

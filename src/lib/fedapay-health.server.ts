import { resolveFedaPayBase } from "./fedapay-environment";

export type FedaPayAccount = { id?: string | number; name?: string; country?: string };

export async function verifyFedaPayApiKey(secretKey: string, configuredMode?: string): Promise<{ accountCount: number; accounts: FedaPayAccount[] }> {
  const key = secretKey.trim();
  if (!key) throw new Error("fedapay_not_configured");
  const base = resolveFedaPayBase(configuredMode, key);
  const response = await fetch(`${base}/v1/accounts`, {
    method: "GET",
    headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    console.error("FedaPay API key check rejected", {
      httpStatus: response.status,
      apiHost: new URL(base).hostname,
      keyType: /^sk_live_/i.test(key) ? "live_secret" : /^sk_(sandbox|test)_/i.test(key) ? "sandbox_secret" : "unrecognized_secret_format",
    });
    throw new Error(response.status === 401 || response.status === 403
      ? `fedapay_invalid_credentials_http_${response.status}`
      : `fedapay_api_unavailable_http_${response.status}`);
  }
  const payload = await response.json().catch(() => null) as { accounts?: unknown } | null;
  if (!payload || !Array.isArray(payload.accounts)) throw new Error("fedapay_invalid_api_response");
  const accounts = payload.accounts.filter((item): item is FedaPayAccount => Boolean(item) && typeof item === "object");
  return { accountCount: accounts.length, accounts };
}

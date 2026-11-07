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
    console.error("FedaPay API key check rejected", { httpStatus: response.status });
    throw new Error(response.status === 401 || response.status === 403 ? "fedapay_invalid_credentials" : "fedapay_api_unavailable");
  }
  const payload = await response.json().catch(() => null) as { accounts?: unknown } | null;
  if (!payload || !Array.isArray(payload.accounts)) throw new Error("fedapay_invalid_api_response");
  const accounts = payload.accounts.filter((item): item is FedaPayAccount => Boolean(item) && typeof item === "object");
  return { accountCount: accounts.length, accounts };
}
